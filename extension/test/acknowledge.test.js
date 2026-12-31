import { jest } from '@jest/globals';
import { PROJECTION_CLOSE_MS } from '../src/content/hud/projectionMotion.js';
import { toggleWorkspace, restoreWorkspace, isWindowVisible, unregisterWindow, PROJECTION_SETTLE_GRACE_MS } from '../src/content/hud/floatingWindow.js';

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
    querySelector(selector) {
        this.queryNodes ||= new Map();
        if (!this.queryNodes.has(selector)) this.queryNodes.set(selector, new Element());
        return this.queryNodes.get(selector);
    }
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
    systemTokens: '', typography: '', ensureSystemFont: jest.fn(), SYSTEM_FONT_STACK: 'monospace'
}));

const { showSystemWindow, showSystemInfo, showSkillsRequiredInfo, showArchitectNote, registerArchitectNote, showSupportReminder, registerSupportReminder } = await import('../src/content/hud/systemWindows.js');
const windows = [];
beforeEach(() => {
    jest.useFakeTimers();
    globalThis.innerWidth = 1440;
    globalThis.innerHeight = 900;
    globalThis.window = { addEventListener: jest.fn() };
    globalThis.matchMedia = () => ({ matches: true });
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
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Reward confirmed', { xp: 50 }));
    globalThis.matchMedia = () => ({ matches: false });
    const closing = acknowledge(info);
    expect(info.panel.classList.add).toHaveBeenCalledWith('projection-closing');
    expect(info.panel.isConnected).toBe(true);
    await jest.advanceTimersByTimeAsync(PROJECTION_CLOSE_MS + PROJECTION_SETTLE_GRACE_MS);
    await closing;
    expect(info.panel.isConnected).toBe(false);
    expect(info.panel.animate).not.toHaveBeenCalled();
    globalThis.matchMedia = () => ({ matches: true });
    expect(isWindowVisible(xp.panel)).toBe(true);
    await toggleWorkspace();
    await toggleWorkspace();
    expect(info.panel.isConnected).toBe(false);
    expect(isWindowVisible(xp.panel)).toBe(true);
    await acknowledge(xp);
    expect(xp.panel.isConnected).toBe(false);
});

test.each([
    'WRONG ANSWER', 'TIME LIMIT EXCEEDED', 'RUNTIME ERROR',
    'COMPILATION ERROR', 'LEVEL UP', 'HUNTER SYNC'
])('%s persists indefinitely, including after hiding and restoring the workspace', async title => {
    const notice = track(showSystemWindow(title, 'System notification'));
    // The bounded animation watchdog is cleared on completion; no notice expiry timer.
    await Promise.resolve();
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(600000);
    expect(notice.panel.isConnected).toBe(true);
    expect(isWindowVisible(notice.panel)).toBe(true);
    await toggleWorkspace();
    await jest.advanceTimersByTimeAsync(600000);
    expect(notice.panel.isConnected).toBe(true);
    expect(notice.panel.style.visibility).toBe('hidden');
    await toggleWorkspace();
    expect(notice.panel.style.visibility).toBe('visible');
    await jest.advanceTimersByTimeAsync(600000);
    expect(notice.panel.isConnected).toBe(true);
    await acknowledge(notice);
    expect(notice.panel.isConnected).toBe(false);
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
    expect(shadow.innerHTML).toContain('min-height:40px');
    expect(shadow.innerHTML).toContain('<div class="window-footer"><button class="acknowledge system-action"');
    expect(html).not.toContain('ACKNOWLEDGE');
    await acknowledge(skills);
    expect(skills.panel.isConnected).toBe(false);
});

test('information and reward acknowledgement use the same angular SYSTEM control', () => {
    const info = track(showSystemInfo('HUNTER LEVEL', 'Level details'));
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Reward confirmed', { xp: 50 }));
    for (const projection of [info, xp]) {
        const html = projection.panel.children[0].shadowRoot.innerHTML;
        const buttonStyles = html.slice(html.indexOf('            .system-action {'), html.indexOf('            .glitching {'));
        expect(buttonStyles).toContain('font:400 14px/1.4 var(--sys-font-secondary)');
        expect(buttonStyles).toContain('letter-spacing:.65px');
        expect(buttonStyles).not.toContain('var(--sys-font-primary)');
        expect(buttonStyles).toContain('color:var(--sys-text)');
        expect(buttonStyles).toContain('background-color:transparent');
        expect(buttonStyles).not.toContain('background-color:var(--sys-frame-dark)');
        expect(buttonStyles).toContain('background-color:var(--sys-glass-border)');
        expect(buttonStyles).toContain('clip-path:polygon(');
        expect(buttonStyles).toContain('min-height:40px');
        expect(buttonStyles).toContain('.system-action:focus-visible');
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
    const xp = track(showSystemWindow('MONSTER DEFEATED', '', { key, submissionNotice: true }));
    await jest.advanceTimersByTimeAsync(30000);
    expect(xp.panel.isConnected).toBe(true);
    expect(showSystemWindow('SYNC PENDING', 'Verification pending', { key })).toBe(xp);
    await jest.advanceTimersByTimeAsync(30000);
    expect(xp.panel.isConnected).toBe(true);
    expect(showSystemWindow('MONSTER DEFEATED', 'Previously defeated', { key, xp: 0, submissionNotice: true })).toBe(xp);
    await jest.advanceTimersByTimeAsync(120000);
    expect(xp.panel.isConnected).toBe(true);
    expect(xp.content.children.some(child => child.textContent === '+0 XP')).toBe(true);
    await acknowledge(xp);
    expect(xp.panel.isConnected).toBe(false);
});

test('an acknowledged submission reward is not recreated by late verification', async () => {
    const key = 'submission-dismissed-test';
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Estimated XP', { key, xp: 50, submissionNotice: true }));
    await acknowledge(xp);
    expect(showSystemWindow('MONSTER DEFEATED', 'Confirmed XP', { key, xp: 50, submissionNotice: true })).toBeNull();
    expect(xp.panel.isConnected).toBe(false);
    const next = track(showSystemWindow('MONSTER DEFEATED', 'Next reward', { key: 'submission-new-test', xp: 10, submissionNotice: true }));
    expect(next.panel.isConnected).toBe(true);
});

test('Wrong Answer stays open through sync updates and does not return after acknowledgement', async () => {
    const options = { key: 'submission-wa-persistence-test', submissionNotice: true };
    const wa = track(showSystemWindow('ATTACK MISSED', 'No XP earned.', options));
    await jest.advanceTimersByTimeAsync(600000);
    expect(wa.panel.isConnected).toBe(true);
    expect(showSystemWindow('SYNC PENDING', 'Verification will retry', options)).toBe(wa);
    await jest.advanceTimersByTimeAsync(600000);
    expect(wa.panel.isConnected).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
    await acknowledge(wa);
    expect(showSystemWindow('HUNTER SYNC', 'Late update', options)).toBeNull();
    expect(wa.panel.isConnected).toBe(false);
});

test('Architect note uses the shared wide frame, exact author, safe external profile links and optional support; it reopens after acknowledgement', async () => {
    const xp = track(showSystemWindow('MONSTER DEFEATED', 'Reward confirmed', { xp: 100 }));
    const note = track(showArchitectNote());
    const html = note.content.innerHTML;
    expect(note.panel.style.cssText).toContain('min(600px, calc(100vw - 24px))');
    expect(html).toContain('<span class="architect-name">— Mayank Tripathi</span>');
    expect(html).toContain('The SYSTEM may be keeping score, but the real character development is happening on your side of the screen.');
    for (const url of ['https://www.linkedin.com/in/mayank-tripathi-ba4917327/', 'https://github.com/me-mayank', 'https://codeforces.com/profile/me_mayank20']) {
        expect(html).toContain('href="' + url + '" target="_blank" rel="noopener noreferrer"');
    }
    expect(html).toContain('Welcome, Player.');
    expect(html).toContain('class="architect-support system-action" href="https://pages.razorpay.com/SupportCFHunterSystemExtension" target="_blank" rel="noopener noreferrer"');
    expect(html).toContain('>Want more features?</a>');
    expect(html).toContain('href="https://chromewebstore.google.com/detail/cf-hunter-system/gjaikjfoofcifpnmonagdcgfcecolkbo/reviews" target="_blank" rel="noopener noreferrer"');
    expect(html).toContain('>Rate on Chrome Web Store</a>');
    expect(html).not.toContain('SUPPORT DEVELOPMENT');
    expect(html).not.toContain('Optional contribution via Razorpay');
    expect(html.match(/<a class="system-action" href=/g)).toHaveLength(3);
    const styles = note.panel.children[0].shadowRoot.innerHTML;
    expect(styles).toContain('.system-action::before, .system-action::after');
    expect(styles).toContain('clip-path:polygon(evenodd,');
    expect(styles).toContain('background-color:transparent');
    expect(styles).toMatch(/\.architect-signature\s*\{[^}]*justify-content:flex-end; text-align:right;/);
    expect(styles).toMatch(/\.architect-section\s*\{[^}]*max-width:444px; margin:0 auto;/);
    expect(styles).toContain('display:flex; flex-wrap:wrap; justify-content:center; gap:8px;');
    expect(styles).toContain('flex:1 1 112px; max-width:min(142px,100%)');
    expect(styles).toContain('flex:1 1 190px; max-width:min(218px,100%)');
    expect(html).toContain('id="architect-channels">Architect\'s Channels</h2>');
    expect(html).toContain('id="architect-evolution">Shape the SYSTEM</h2>');
    expect(html.indexOf('— Mayank Tripathi')).toBeLessThan(html.indexOf('id="architect-channels"'));
    expect(html).toContain('aria-labelledby="architect-evolution"');
    expect(html).toContain('class="architect-actions"');
    expect(styles).toContain('<button class="acknowledge system-action"');
    expect(showArchitectNote()).toBe(note);
    await acknowledge(note);
    expect(note.panel.isConnected).toBe(false);
    expect(isWindowVisible(xp.panel)).toBe(true);
    const reopened = track(showArchitectNote());
    expect(reopened).not.toBe(note);
    expect(isWindowVisible(reopened.panel)).toBe(true);
});

test('first visible Codeforces page claims welcome and manual diamond event reopens after dismissal', async () => {
    const events = {};
    document.addEventListener = (name, fn) => { events[name] = fn; };
    document.hidden = true;
    globalThis.chrome = { runtime: { sendMessage: jest.fn(async () => true) } };
    registerArchitectNote();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    document.hidden = false;
    await events.visibilitychange();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'CLAIM_ARCHITECT_WELCOME' });
    expect(document.body.children).toHaveLength(1);
    const note = track(showArchitectNote());
    await acknowledge(note);
    events['hunter-system-architect-note']();
    const reopened = track(showArchitectNote());
    expect(reopened).not.toBe(note);
    await events.visibilitychange();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
});


test('reminder has voluntary contribution and rating buttons, normal Not Now dismissal, and a separate 30-day snooze', async () => {
    globalThis.chrome = { runtime: { sendMessage: jest.fn(async () => true) } };
    const reminder = track(showSupportReminder());
    const html = reminder.content.innerHTML;
    expect(html).toContain('>Want more features?</a>');
    expect(html).toContain('>Rate on Chrome Web Store</a>');
    expect(html).toContain("Don't show this for 30 days");
    expect(reminder.panel.children[0].shadowRoot.innerHTML).toContain('>NOT NOW</button>');
    expect(showSupportReminder()).toBe(reminder);
    await reminder.content.querySelector('.reminder-snooze').onclick();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'SNOOZE_SUPPORT_REMINDER' });
    expect(reminder.panel.isConnected).toBe(false);
});

test('snooze never claims it saved a preference when local storage fails, and preview does not modify real schedule', async () => {
    globalThis.chrome = { runtime: { sendMessage: jest.fn(async () => false) } };
    const reminder = track(showSupportReminder());
    await reminder.content.querySelector('.reminder-snooze').onclick();
    expect(reminder.panel.isConnected).toBe(true);
    expect(reminder.content.querySelector('.reminder-snooze').disabled).toBe(false);
    expect(reminder.content.querySelector('.reminder-status').textContent).toContain('Could not save');
    await reminder.close();
    chrome.runtime.sendMessage.mockClear();
    const preview = track(showSupportReminder({ preview: true }));
    await preview.content.querySelector('.reminder-snooze').onclick();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(preview.panel.isConnected).toBe(false);
});

test('the automatic reminder is checked only on a visible, focused quiet page with no open secondary projections', async () => {
    const messages = jest.fn(async () => true);
    globalThis.chrome = { runtime: { sendMessage: messages } };
    globalThis.document.hasFocus = () => true;
    globalThis.document.addEventListener = jest.fn();
    globalThis.window.location = { href: 'https://codeforces.com/contest/123/problem/A' };
    document.querySelectorAll = () => [];
    document.querySelector = () => null;
    registerSupportReminder({ mode: 'production', handle: 'hunter' });
    await jest.advanceTimersByTimeAsync(1200);
    expect(messages).not.toHaveBeenCalled();
    globalThis.window.location.href = 'https://codeforces.com/profile/hunter';
    const info = track(showSystemInfo('HUNTER LEVEL'));
    registerSupportReminder({ mode: 'production', handle: 'hunter' });
    await jest.advanceTimersByTimeAsync(1200);
    expect(messages).not.toHaveBeenCalled();
    await info.close();
    const focus = window.addEventListener.mock.calls.find(([event]) => event === 'focus')[1];
    await focus();
    expect(messages).toHaveBeenCalledWith({ type: 'CLAIM_SUPPORT_REMINDER' });
    track(showSupportReminder());
    await focus();
    expect(messages).toHaveBeenCalledTimes(1);
});


test('rated practice problems use their published DOM difficulty for both the reminder claim and snooze', async () => {
    globalThis.window.location = { href: 'https://codeforces.com/contest/123/problem/A' };
    globalThis.document.hasFocus = () => true;
    globalThis.document.addEventListener = jest.fn();
    document.querySelectorAll = () => [];
    document.querySelector = selector => selector === 'span[title="Difficulty"]' ? { textContent: '*1600' } : null;
    const messages = jest.fn(async () => true);
    globalThis.chrome = { runtime: { sendMessage: messages } };
    registerSupportReminder({ mode: 'production', handle: 'hunter' });
    await jest.advanceTimersByTimeAsync(1200);
    expect(messages).toHaveBeenCalledWith({ type: 'CLAIM_SUPPORT_REMINDER', problemRating: 1600 });
    const reminder = track(showSupportReminder());
    await reminder.content.querySelector('.reminder-snooze').onclick();
    expect(messages).toHaveBeenCalledWith({ type: 'SNOOZE_SUPPORT_REMINDER', problemRating: 1600 });
    expect(reminder.panel.isConnected).toBe(false);
});
