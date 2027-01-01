import { jest } from '@jest/globals';

// Each boot reloads the actual modules with fresh in-document maps and the
// same browser-session storage, as a full document refresh would.
class Element {
    constructor(tag = 'div') {
        this.tag = tag;
        this.style = {};
        this.children = [];
        this.events = {};
        this.attributes = {};
        this.isConnected = true;
        this.classes = new Set();
        this.classList = {
            add: jest.fn((...names) => names.forEach(name => this.classes.add(name))),
            remove: jest.fn((...names) => names.forEach(name => this.classes.delete(name)))
        };
    }
    appendChild(child) { this.children.push(child); }
    replaceChildren() { this.children = []; }
    querySelector() { return null; }
    setAttribute(name, value) { this.attributes[name] = value; }
    hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
    matches(selector) { return selector.includes('button') && this.tag === 'button'; }
    addEventListener(event, listener) { this.events[event] = listener; }
    getClientRects() { return [{}]; }
    getBoundingClientRect() {
        return { left: parseFloat(this.style.left) || 0, top: parseFloat(this.style.top) || 0, width: this.tag === 'main' ? 600 : 300, height: 240 };
    }
    attachShadow() {
        const cache = new Map();
        const node = selector => {
            if (!cache.has(selector)) cache.set(selector, new Element());
            return cache.get(selector);
        };
        return this.shadowRoot = { innerHTML: '', appendChild: child => this.children.push(child), querySelector: node, getElementById: node };
    }
    remove() { this.isConnected = false; }
    setPointerCapture() {}
    animate() { return { finished: Promise.resolve(), cancel() {} }; }
}
jest.unstable_mockModule('../src/content/components/SystemFrame.js', () => ({
    SystemFrame: class {
        constructor({ compact } = {}) {
            this.element = new Element(compact ? 'secondary' : 'main');
            this.shadowRoot = this.element.attachShadow();
        }
        appendChild(child) { this.element.appendChild(child); }
    }
}));
jest.unstable_mockModule('../src/content/components/SystemHeader.js', () => ({
    SystemHeader: class {
        constructor(title, options) {
            this.element = new Element();
            this.element.title = title;
            this.element.close = options.onClose;
            this.element.info = options.onInfo;
            this.grip = this.element.grip = this.element;
            this.element.setAttribute('data-system-drag-band', '');
        }
    }
}));
jest.unstable_mockModule('../src/content/components/sharedStyles.js', () => ({
    systemTokens: '', typography: '', ensureSystemFont: jest.fn(), SYSTEM_FONT_STACK: "'Share Tech Mono', 'Courier New', monospace"
}));

let values;
beforeEach(() => { values = new Map(); });
async function boot(scope = 'production/hunter', { main = true, pageType = 'PROFILE', url = 'https://codeforces.com/profile/hunter', withNav = false, reducedMotion = true, width = 1440, height = 900 } = {}) {
    jest.resetModules();
    globalThis.innerWidth = width;
    globalThis.innerHeight = height;
    globalThis.window = { innerWidth, innerHeight, location: { href: url }, addEventListener: jest.fn() };
    globalThis.matchMedia = () => ({ matches: reducedMotion });
    globalThis.sessionStorage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
    const events = {};
    const nav = withNav ? new Element('ul') : null;
    globalThis.document = {
        createElement: tag => new Element(tag), body: new Element('body'), head: new Element('head'),
        getElementById: () => null, querySelector: selector => selector === '.menu-list.main-menu-list' ? nav : null, addEventListener: (type, callback) => { (events[type] ||= []).push(callback); }
    };
    const store = await import('../src/storage/workspaceState.js');
    const floating = await import('../src/content/hud/floatingWindow.js');
    const projections = await import('../src/content/hud/systemWindows.js');
    const { initHUD } = await import('../src/content/hud/hudRoot.js');
    floating.initializeWorkspaceVisibility(store.initializeWorkspaceStorage(scope));
    const hud = main ? initHUD(pageType) : null;
    const restored = projections.restoreSavedWindows();
    return { store, floating, projections, hud, restored, events, nav };
}
const position = panel => [panel.style.left, panel.style.top, panel.style.zIndex];
const headerOf = projection => projection.panel.children[0].shadowRoot.getElementById('header').children[0];
const pointer = (panel, path, { offset = 5, button = 0 } = {}) => {
    const rect = panel.getBoundingClientRect();
    const preventDefault = jest.fn();
    panel.events.pointerdown({ button, composedPath: () => path, preventDefault, pointerId: 1,
        clientX: rect.left + offset, clientY: rect.top + 5 });
    return preventDefault;
};
const drag = (panel, grip, x, y, offset = 5) => {
    const child = new Element();
    const prevented = pointer(panel, [child, grip, panel], { offset });
    expect(prevented).toHaveBeenCalledTimes(1);
    expect(grip.style.cursor).toBe('grabbing');
    panel.onpointermove({ pointerId: 1, clientX: x + offset, clientY: y + 5 });
    panel.onlostpointercapture({ pointerId: 1 });
    expect(grip.style.cursor).toBe('grab');
};
const state = store => JSON.parse(values.get(store.WORKSPACE_STORAGE_KEY));

test('the full header band, including its right edge and replacement main headers, drags while nested controls stay clickable', async () => {
    const { hud, projections, store } = await boot();
    const mainHeader = new Element();
    mainHeader.setAttribute('data-system-drag-band', '');
    drag(hud.container, mainHeader, 140, 120, 580);
    expect(position(hud.container).slice(0,2)).toEqual(['140px', '120px']);
    const replacement = new Element();
    replacement.setAttribute('data-system-drag-band', '');
    drag(hud.container, replacement, 260, 180, 580);
    expect(position(hud.container).slice(0,2)).toEqual(['260px', '180px']);
    expect(JSON.parse(values.get('hunter_system_hud_state'))).toMatchObject({ left:'260px', top:'180px' });
    const note = projections.showArchitectNote();
    const header = headerOf(note).grip;
    const original = position(note.panel).slice(0,2);
    const button = new Element('button');
    const icon = new Element('svg');
    expect(pointer(note.panel, [icon, button, header, note.panel])).not.toHaveBeenCalled();
    expect(pointer(note.panel, [new Element(), note.panel])).not.toHaveBeenCalled();
    expect(pointer(note.panel, [header, note.panel], { button: 2 })).not.toHaveBeenCalled();
    expect(note.panel.onpointermove).toBeUndefined();
    expect(position(note.panel).slice(0,2)).toEqual(original);
    drag(note.panel, header, 400, 220, 280);
    expect(state(store).records.find(r => r.id === 'info:FROM THE ARCHITECT').layout).toMatchObject({ left:400, top:220, pinned:true });
});

test('main, skills, Architect and separate level / local XP panels reload in their dragged positions and stack order', async () => {
    const first = await boot();
    const { projections: p, floating: f, hud } = first;
    const skills = p.showSkillsRequiredInfo();
    const note = p.showArchitectNote();
    const level = p.showSystemWindow('LEVEL UP', 'Hunter Level 12 → 13');
    const xp = p.showSystemWindow('MONSTER DEFEATED', 'Estimated', { key: 'submission-10', xp: 30, submissionNotice: true });
    drag(skills.panel, headerOf(skills).grip, 45, 90);
    drag(note.panel, headerOf(note).grip, 800, 400);
    f.bringForward(hud.container);
    drag(xp.panel, headerOf(xp).grip, 1040, 100);
    const previous = [hud.container, skills.panel, note.panel, level.panel, xp.panel].map(position);
    const snapshot = state(first.store);
    expect(snapshot.records).toHaveLength(5);
    expect(JSON.stringify(snapshot)).not.toContain('<div class=');
    const next = await boot();
    expect(next.restored).toHaveLength(4);
    expect([next.hud.container, ...next.restored.map(w => w.panel)].map(position)).toEqual(previous);
    expect(next.restored.every(w => next.floating.isWindowVisible(w.panel))).toBe(true);
    expect(next.restored[0].content.innerHTML).toContain('STRENGTH');
    expect(next.restored[1].content.innerHTML).toContain('Welcome, Player.');
    expect(next.restored[1].content.innerHTML).toContain('Want more features?');
    expect(next.restored[2].content.children[1].textContent).toBe('Hunter Level 12 → 13');
    expect(next.restored[3].content.children.some(node => node.textContent === '+30 XP')).toBe(true);
});

test('shortcut hidden state and separately collapsed main survive reload; restored positions clamp to a smaller viewport', async () => {
    const first = await boot();
    const note = first.projections.showArchitectNote();
    drag(note.panel, headerOf(note).grip, 1000, 500);
    await first.floating.toggleWorkspace();
    expect(state(first.store).hidden).toBe(true);
    const next = await boot('production/hunter', { width: 800, height: 600 });
    expect(next.floating.isWorkspaceHidden()).toBe(true);
    expect(next.floating.isWindowVisible(next.hud.container)).toBe(false);
    expect(next.floating.isWindowVisible(next.restored[0].panel)).toBe(false);
    expect(parseFloat(next.restored[0].panel.style.left)).toBeLessThanOrEqual(488);
    await next.floating.toggleWorkspace();
    expect(next.floating.isWindowVisible(next.restored[0].panel)).toBe(true);
    // A main close is independent from the secondary note.
    next.floating.bringForward(next.hud.container);
    await next.floating.toggleMainWindow(next.hud.container);
    const third = await boot('production/hunter', { width: 800, height: 600 });
    expect(third.floating.isWindowOpen(third.hud.container)).toBe(false);
    expect(third.floating.isWindowVisible(third.restored[0].panel)).toBe(true);
});

test('acknowledgement is committed before the close animation; late same-key reward is suppressed after refresh', async () => {
    const first = await boot();
    const info = first.projections.showSystemInfo('MANA POWER');
    const xp = first.projections.showSystemWindow('MONSTER DEFEATED', 'XP', { key: 'submission-1', xp: 10, submissionNotice: true });
    const closingInfo = info.close();
    const closingXP = xp.close();
    // No animation completion or page unload handler is needed to save.
    expect(state(first.store).records.map(x => x.id)).toEqual(['main']);
    const second = await boot();
    expect(second.restored).toHaveLength(0);
    expect(second.projections.showSystemWindow('MONSTER DEFEATED', 'XP', { key: 'submission-1', xp: 20, submissionNotice: true })).toBeNull();
    expect(second.projections.showSystemWindow('XP CORRECTION', 'Correction', { key: 'submission-1-correction', xp: 20, submissionNotice: true })).not.toBeNull();
    expect(second.projections.showSystemInfo('MANA POWER')).not.toBeNull();
    await Promise.all([closingInfo, closingXP]);
});

test('shared reward retains only its layout and opens with latest registry receipt, never stale XP', async () => {
    const first = await boot();
    const old = first.projections.showSystemWindow('MONSTER DEFEATED', 'Estimated', { key: 'submission-42', sharedNotice: true, submissionNotice: true, xp: 40 });
    first.projections.showSystemWindow('MONSTER DEFEATED', 'Other', { key: 'submission-stale', sharedNotice: true, submissionNotice: true, xp: 15 });
    drag(old.panel, headerOf(old).grip, 1000, 120);
    const oldPosition = position(old.panel);
    const record = state(first.store).records.find(r => r.key === 'submission-42');
    expect(record.kind).toBe('shared');
    expect(record).not.toHaveProperty('xp');
    expect(record).not.toHaveProperty('message');
    const next = await boot();
    expect(next.restored).toHaveLength(0);
    const ack = jest.fn();
    const confirmed = next.projections.showSystemWindow('MONSTER DEFEATED', 'Confirmed', { key: 'submission-42', sharedNotice: true, submissionNotice: true, xp: 50, onAcknowledge: ack });
    expect(position(confirmed.panel)).toEqual(oldPosition);
    expect(confirmed.content.children.some(node => node.textContent === '+50 XP')).toBe(true);
    next.projections.reconcileSharedLayouts(['submission-42']);
    expect(state(next.store).records.some(r => r.key === 'submission-stale')).toBe(false);
    await confirmed.close();
    expect(ack).toHaveBeenCalledTimes(1);
    const third = await boot();
    expect(third.projections.showSystemWindow('MONSTER DEFEATED', 'Confirmed', { key: 'submission-42', sharedNotice: true, submissionNotice: true, xp: 50 })).toBeNull();
});

test('a newly detected verdict is visible over a hidden workspace, survives navigation and respects acknowledgement', async () => {
    const first = await boot();
    const info = first.projections.showSystemInfo('MANA POWER');
    await first.floating.toggleWorkspace();
    const options = { key: 'submission-900', sharedNotice: true, submissionNotice: true, xp: 84 };
    const xp = first.projections.showSystemWindow('MONSTER DEFEATED', 'Estimated', options);
    expect(first.floating.isWorkspaceHidden()).toBe(true);
    expect(first.floating.isWindowVisible(xp.panel)).toBe(true);
    expect(first.floating.isWindowVisible(first.hud.container)).toBe(false);
    expect(first.floating.isWindowVisible(info.panel)).toBe(false);
    expect(state(first.store).records.find(r => r.key === options.key).layout.alertVisible).toBe(true);
    const original = position(xp.panel);
    const next = await boot('production/hunter', { main: false, pageType: 'OTHER', url: 'https://codeforces.com/blog/entry/123' });
    const confirmed = next.projections.showSystemWindow('MONSTER DEFEATED', 'Confirmed', { ...options, xp: 85 });
    expect(next.floating.isWindowVisible(confirmed.panel)).toBe(true);
    expect(next.floating.isWindowVisible(next.restored[0].panel)).toBe(false);
    expect(position(confirmed.panel)).toEqual(original);
    expect(confirmed.content.children.some(node => node.textContent === '+85 XP')).toBe(true);
    // An explicit hide suppresses an already seen receipt, even after reload.
    await next.floating.toggleWorkspace();
    await next.floating.toggleWorkspace();
    expect(state(next.store).records.find(r => r.key === options.key).layout.alertVisible).toBeUndefined();
    const third = await boot('production/hunter', { main: false });
    const hidden = third.projections.showSystemWindow('MONSTER DEFEATED', 'Confirmed', { ...options, xp: 85 });
    expect(third.floating.isWindowVisible(hidden.panel)).toBe(false);
    const ack = jest.fn();
    const correctionOptions = { ...options, key: 'submission-900-correction', xp: 90, onAcknowledge: ack };
    const correction = third.projections.showSystemWindow('XP CORRECTION', 'Adjusted', correctionOptions);
    expect(third.floating.isWindowVisible(correction.panel)).toBe(true);
    expect(third.floating.isWindowVisible(hidden.panel)).toBe(false);
    await correction.close();
    expect(ack).toHaveBeenCalledTimes(1);
    expect(third.projections.showSystemWindow('XP CORRECTION', 'Adjusted', correctionOptions)).toBeNull();
});

test('ordinary info windows restore on unsupported pages in the same tab; signed-in account or backend changes clear snapshots', async () => {
    const first = await boot();
    first.projections.showSystemInfo('HUNTER LEVEL');
    first.projections.showSystemWindow('LEVEL UP', 'Level 50');
    const otherPage = await boot('production/hunter', { main: false });
    expect(otherPage.restored).toHaveLength(2);
    const otherMode = await boot('staging/hunter');
    expect(otherMode.restored).toHaveLength(0);
    otherMode.projections.showSystemInfo('MANA POWER');
    const otherAccount = await boot('staging/another');
    expect(otherAccount.restored).toHaveLength(0);
});

test('malformed storage and injected HTML cannot become active markup on reload', async () => {
    const first = await boot();
    const key = first.store.WORKSPACE_STORAGE_KEY;
    values.set(key, '{not valid');
    expect((await boot()).restored).toHaveLength(0);
    values.set(key, JSON.stringify({
        version: 1, scope: 'production/hunter', hidden: false, records: [
            { id: 'info:HUNTER LEVEL', kind: 'info', infoId: 'HUNTER LEVEL', message: '<img src=x onerror=evil()>' },
            { id: 'info:bogus', kind: 'info', infoId: 'unknown', message: '<img src=x onerror=evil()>' },
            { id: 'notice:test', kind: 'notice', key: 'test', title: '<img src=x onerror=evil()>', message: 'Text only', layout: { left: 'nope' } }
        ]
    }));
    const next = await boot();
    expect(next.restored).toHaveLength(2);
    expect(next.restored[0].content.innerHTML).toContain('comprehensive measure');
    expect(next.restored[0].content.innerHTML).not.toContain('onerror=');
    expect(next.restored[1].content.children[0].textContent).toBe('<img src=x onerror=evil()>');
});

test('daily quest opens on a non-HUD page, restores its own window position and updates after local verified AC', async () => {
    jest.useFakeTimers();
    try {
        const first = await boot('production/hunter', { main: false });
        const { dailyQuestKey, localQuestDate } = await import('../src/storage/dailyQuest.js');
        const key = dailyQuestKey('production', 'hunter');
        let stored = { date: localQuestDate(), quest: { date: localQuestDate(), assignedAt: Date.now(),
            problems: [
                { contestId: 123, index: 'A1', name: '<b>Practice</b>', rating: 1100 },
                { contestId: 456, index: 'B', name: 'Second target', rating: 1200, completedAt: Date.now() },
                { contestId: 789, index: 'C', name: 'Third target', rating: 1400 }
            ] } };
        let change, command;
        globalThis.chrome = {
            storage: { local: { get: async key => ({ [key]: structuredClone(stored) }) },
                onChanged: { addListener: fn => { change = fn; } } },
            runtime: { sendMessage: jest.fn(), onMessage: { addListener: fn => { command = fn; } } }
        };
        first.projections.registerDailyQuests({ mode: 'production', handle: 'hunter' });
        const launcher = document.body.children.find(node => node.id === 'hunter-system-nav-control').children.find(node => node.id === 'hunter-daily-quest-launcher');
        await jest.advanceTimersByTimeAsync(3000);
        const questLabel = launcher.children[0];
        expect(questLabel.tag).toBe('span');
        expect(questLabel.textContent).toBe('QUEST 1/3');
        const questStyles = document.head.children.find(node => node.textContent?.includes('.hunter-system-nav-control > button')).textContent;
        expect(questStyles).toMatch(/\.hunter-system-nav-control > button > span\s*\{[^}]*animation: periodic-text-glitch 3s infinite;/);
        expect(questStyles).toContain('.hunter-system-nav-control > button:hover > span, .hunter-system-nav-control > button:focus-visible > span');
        expect(questStyles).toContain('@media(prefers-reduced-motion:reduce)');
        expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
        launcher.onclick();
        const panel = document.body.children.find(node => node.className === 'hunter-system-window');
        const body = panel.children[0].shadowRoot.querySelector('.body');
        const list = body.children.find(node => node.className === 'quest-list');
        expect(list.tag).toBe('ul');
        expect(list.children).toHaveLength(3);
        expect(list.children[0].children[0].className).toBe('quest-marker');
        expect(list.children[0].children[0].attributes['aria-hidden']).toBe('true');
        expect(list.children[0].children[1].children[0].textContent).toBe('<b>Practice</b>');
        expect(list.children[0].children[2].textContent).toBe('[0/1]');
        expect(list.children[0].children[3].href).toBe('https://codeforces.com/problemset/problem/123/A1');
        expect(list.children[0].children[3].className).toBe('system-action quest-engage');
        expect(list.children[0].children[3].target).toBe('_blank');
        expect(list.children[0].children[3].rel).toBe('noopener noreferrer');
        expect(list.children[1].className).toBe('quest-row complete');
        expect(list.children[1].children[2].textContent).toBe('[1/1]');
        expect(list.children[1].children[3].textContent).toBe('CLEARED');
        expect(list.children[1].children[3].href).toBeUndefined();
        const progress = body.children.find(node => node.className === 'quest-progress');
        expect(progress.attributes).toMatchObject({ role: 'progressbar', 'aria-valuemax': '3', 'aria-valuenow': '1' });
        expect(progress.children.map(node => node.className)).toEqual(['quest-segment filled', 'quest-segment', 'quest-segment']);
        const shell = panel.children[0].shadowRoot.innerHTML;
        expect(shell).toContain('window-footer quest-footer');
        expect(shell).toContain('grid-template-columns:18px minmax(0,1fr) 50px clamp(104px, 23%, 124px)');
        expect(shell).toContain('border:1px solid var(--sys-glass-border)');
        expect(shell).toContain('width:min(100%,clamp(112px, 26%, 144px)); min-height:40px');
        expect(shell).toContain('<button class="acknowledge system-action" type="button">CLOSE</button>');
        // The CLOSE button inherits the normal high-contrast SYSTEM outline
        // instead of overriding it with the low-opacity secondary frame color.
        expect(shell).not.toContain('.quest-footer .system-action::before');
        expect(shell).not.toContain('.quest-footer .system-action:hover::before');
        expect(shell).toMatch(/\.system-action::before\s*\{[^}]*background-color:var\(--sys-glass-border\)/);
        expect(shell).toContain('clip-path:polygon(evenodd,');
        expect(shell).not.toContain('.quest-row .quest-engage::after');
        expect(shell).toContain('@media(max-width:480px)');
        drag(panel, headerOf({ panel }).grip, 720, 330);
        const dragged = position(panel).slice(0,2);
        // Navigation button toggles off and on; reuse the same projection.
        expect(launcher.attributes['aria-keyshortcuts']).toBe('Alt+Q');
        await launcher.onclick();
        expect(first.floating.isWindowVisible(panel)).toBe(false);
        expect(launcher.attributes['aria-expanded']).toBe('false');
        expect(state(first.store).records).toEqual([]);
        const keyboard = event => first.events.keydown[0](event);
        const keyPress = { altKey: true, code: 'KeyQ', key: 'œ', preventDefault: jest.fn() };
        keyboard(keyPress);
        expect(first.floating.isWindowVisible(panel)).toBe(true);
        expect(position(panel).slice(0,2)).toEqual(dragged);
        expect(launcher.attributes['aria-expanded']).toBe('true');
        // A native command for the same physical keypress must not toggle again.
        command({ type: 'TOGGLE_QUEST', at: Date.now() });
        expect(first.floating.isWindowVisible(panel)).toBe(true);
        keyboard({ ...keyPress, repeat: true });
        expect(first.floating.isWindowVisible(panel)).toBe(true);
        await jest.advanceTimersByTimeAsync(400);
        command({ type: 'TOGGLE_QUEST', at: Date.now() });
        expect(first.floating.isWindowVisible(panel)).toBe(false);
        // Reopen while a close is settling; no duplicate projections.
        launcher.onclick();
        expect(first.floating.isWindowVisible(panel)).toBe(true);
        expect(document.body.children.filter(node => node.className === 'hunter-system-window')).toHaveLength(1);
        await first.floating.toggleWorkspace();
        expect(launcher.attributes['aria-expanded']).toBe('false');
        launcher.onclick();
        expect(first.floating.isWindowVisible(panel)).toBe(true);
        expect(launcher.attributes['aria-expanded']).toBe('true');
        const original = position(panel);
        expect(state(first.store).records).toEqual([expect.objectContaining({ id: 'daily-quest', kind: 'quest' })]);
        const next = await boot('production/hunter', { main: false });
        next.projections.registerDailyQuests({ mode: 'production', handle: 'hunter' });
        await jest.advanceTimersByTimeAsync(3000);
        const restored = document.body.children.find(node => node.className === 'hunter-system-window');
        expect(position(restored)).toEqual(original);
        expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
        stored.quest.problems[0].completedAt = Date.now();
        change({ [key]: { newValue: stored } }, 'local');
        const restoredLauncher = document.body.children.find(node => node.id === 'hunter-system-nav-control').children.find(node => node.id === 'hunter-daily-quest-launcher');
        const restoredLabel = restoredLauncher.children[0];
        expect(restoredLabel.textContent).toBe('QUEST 2/3');
        const content = restored.children[0].shadowRoot.querySelector('.body');
        const row = content.children.find(node => node.className === 'quest-list').children[0];
        expect(row.children[2].textContent).toBe('[1/1]');
        expect(row.children[3].textContent).toBe('CLEARED');
        const partial = content.children.find(node => node.className === 'quest-progress');
        expect(partial.attributes['aria-valuenow']).toBe('2');
        expect(partial.children.map(node => node.className)).toEqual(['quest-segment filled', 'quest-segment filled', 'quest-segment']);
        stored.quest.problems[2].completedAt = Date.now();
        change({ [key]: { newValue: stored } }, 'local');
        expect(restoredLauncher.children[0]).toBe(restoredLabel);
        expect(restoredLabel.textContent).toBe('QUEST 3/3');
        const completed = content.children.find(node => node.className === 'quest-progress complete');
        expect(completed.attributes['aria-valuenow']).toBe('3');
        expect(completed.children.every(node => node.className === 'quest-segment filled')).toBe(true);
        expect(content.children.find(node => node.className === 'quest-note complete').textContent).toContain('DAILY QUEST CLEARED');
        // A catalogue with no eligible targets must not show misleading 0/0
        // progress or mark the quest as completed.
        stored.quest.problems = [];
        change({ [key]: { newValue: stored } }, 'local');
        expect(restoredLauncher.children[0]).toBe(restoredLabel);
        expect(restoredLabel.textContent).toBe('QUEST');
        expect(restoredLauncher.attributes['data-complete']).toBe('false');
        expect(content.children.some(node => node.className.startsWith('quest-progress'))).toBe(false);
        expect(content.children.find(node => node.className === 'quest-status').textContent).toContain('No unsolved targets');
        await headerOf({ panel: restored }).close();
        expect(next.floating.isWindowVisible(restored)).toBe(false);
        expect(state(next.store).records).toEqual([]);
        expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    } finally {
        jest.useRealTimers();
    }
});

test.each([
    ['PROFILE', 'https://codeforces.com/profile/another', false],
    ['PROBLEM', 'https://codeforces.com/contest/123/problem/A1', true],
    ['PROBLEM', 'https://codeforces.com/problemset/problem/456/A1', false],
    ['CONTEST', 'https://codeforces.com/contest/123', false],
])('%s analysis at %s shares a single daily quest projection with navigation', async (pageType, url, isTarget) => {
    jest.useFakeTimers();
    try {
        const { hud, projections, floating, nav } = await boot('production/hunter', { pageType, url, withNav: true });
        const { dailyQuestKey, localQuestDate } = await import('../src/storage/dailyQuest.js');
        const key = dailyQuestKey('production', 'hunter');
        const stored = { date: localQuestDate(), quest: { date: localQuestDate(), problems: [
            { contestId: 123, index: 'A1', name: 'First', rating: 1100 },
            { contestId: 456, index: 'B', name: 'Second', rating: 1200, completedAt: Date.now() },
            { contestId: 789, index: 'C', name: 'Third', rating: 1300 }
        ] } };
        let change;
        globalThis.chrome = {
            storage: { local: { get: async key => ({ [key]: structuredClone(stored) }) },
                onChanged: { addListener: fn => { change = fn; } } },
            runtime: { sendMessage: jest.fn(), onMessage: { addListener: jest.fn() } }
        };
        expect(hud.questEntry.element.hidden).toBe(true);
        projections.registerDailyQuests({ mode: 'production', handle: 'hunter', analysisEntry: hud.questEntry });
        await jest.advanceTimersByTimeAsync(3000);
        expect(nav.children).toHaveLength(1);
        const group = nav.children[0].children[0];
        expect(group.id).toBe('hunter-system-nav-control');
        expect(group.children).toHaveLength(2);
        const [system, quest] = group.children;
        expect(system.children[0].textContent).toBe('SYSTEM');
        expect(quest.children[0].textContent).toBe('QUEST 1/3');
        const entry = hud.questEntry.element;
        expect(entry.hidden).toBe(false);
        expect(hud.container.children).toContain(entry);
        expect(hud.content.children).not.toContain(entry);
        const module = entry.children.find(child => child.className === 'module');
        const [objective, row] = module.children;
        const [progress, button] = row.children[1].children;
        expect(progress.textContent).toBe('[1/3]');
        expect(objective.hidden).toBe(!isTarget);
        if (isTarget) expect(objective.children[1].textContent).toBe('INCOMPLETE · [0/1]');
        expect(button.textContent).toBe('OPEN');
        button.onclick();
        const panel = document.body.children.find(node => node.className === 'hunter-system-window');
        expect(floating.isWindowVisible(panel)).toBe(true);
        expect(floating.isWindowVisible(hud.container)).toBe(true);
        expect(button.textContent).toBe('CLOSE');
        expect(quest.attributes['aria-expanded']).toBe('true');
        // Replacing any Hunter, Monster or Gate analysis does not remove its
        // shared entry or reset the quest projection.
        hud.content.replaceChildren();
        expect(hud.container.children).toContain(entry);
        stored.quest.problems[0].completedAt = Date.now();
        change({ [key]: { newValue: structuredClone(stored) } }, 'local');
        expect(progress.textContent).toBe('[2/3]');
        expect(quest.children[0].textContent).toBe('QUEST 2/3');
        if (isTarget) expect(objective.children[1].textContent).toBe('CLEARED · [1/1]');
        stored.quest.problems[2].completedAt = Date.now();
        change({ [key]: { newValue: structuredClone(stored) } }, 'local');
        expect(progress.attributes['data-complete']).toBe('true');
        expect(quest.attributes['data-complete']).toBe('true');
        await quest.onclick();
        expect(button.textContent).toBe('OPEN');
        expect(quest.attributes['aria-expanded']).toBe('false');
        expect(floating.isWindowVisible(panel)).toBe(false);
        expect(floating.isWindowVisible(hud.container)).toBe(true);
        button.onclick();
        expect(floating.isWindowVisible(panel)).toBe(true);
        expect(document.body.children.filter(node => node.className === 'hunter-system-window')).toHaveLength(1);
        await button.onclick();
        expect(floating.isWindowVisible(panel)).toBe(false);
        expect(quest.attributes['aria-expanded']).toBe('false');
        expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    } finally {
        jest.useRealTimers();
    }
});

test('guest analysis does not get a quest segment or a quest module', async () => {
    const { hud, projections, nav } = await boot('production/guest', { withNav: true });
    projections.registerDailyQuests({ mode: 'production', handle: 'guest', analysisEntry: hud.questEntry });
    expect(nav.children[0].children[0].children).toHaveLength(1);
    expect(hud.questEntry.element.hidden).toBe(true);
});

test('actual SYSTEM/QUEST launchers, shortcuts and XP/Architect windows recover together after an interrupted reveal', async () => {
    jest.useFakeTimers();
    try {
        const { hud, projections, floating, nav, events } = await boot('production/hunter', { withNav: true, reducedMotion: false });
        const { dailyQuestKey, localQuestDate } = await import('../src/storage/dailyQuest.js');
        const { registerWorkspaceShortcut } = await import('../src/content/hud/workspaceShortcut.js');
        const key = dailyQuestKey('production', 'hunter');
        const stored = { date: localQuestDate(), quest: { date: localQuestDate(), problems: [
            { contestId: 123, index: 'A', name: 'Training', rating: 1100 }
        ] } };
        const commands = [];
        globalThis.chrome = {
            storage: { local: { get: async () => ({ [key]: stored }) }, onChanged: { addListener: jest.fn() } },
            runtime: { sendMessage: jest.fn(), onMessage: { addListener: fn => commands.push(fn) } }
        };
        registerWorkspaceShortcut();
        projections.registerDailyQuests({ mode: 'production', handle: 'hunter', analysisEntry: hud.questEntry });
        const [system, quest] = nav.children[0].children[0].children;
        const note = projections.showArchitectNote();
        const xp = projections.showSystemWindow('MONSTER DEFEATED', 'Confirmed XP', { xp: 30 });
        quest.onclick();
        const questPanel = document.body.children.find(node => node !== xp.panel && node !== note.panel && node.className === 'hunter-system-window');
        const panels = [hud.container, questPanel, note.panel, xp.panel];
        expect(panels.every(panel => panel.classes.has('projection-opening'))).toBe(true);
        const press = code => events.keydown.forEach(fn => fn({ altKey: true, code, preventDefault: jest.fn() }));
        await jest.advanceTimersByTimeAsync(100);
        press('KeyS');
        expect(panels.every(panel => panel.style.visibility === 'hidden' && panel.inert)).toBe(true);
        press('KeyS');
        expect(panels.every(panel => panel.classes.has('projection-opening'))).toBe(true);
        // Tab lifecycle resumes while every projection is mid-reveal.
        events.visibilitychange.forEach(fn => fn({ type: 'visibilitychange' }));
        expect(panels.every(panel => !panel.classes.has('projection-opening') && !panel.classes.has('projection-closing') && panel.style.visibility === 'visible' && !panel.inert)).toBe(true);
        await jest.advanceTimersByTimeAsync(400);
        press('KeyQ');
        expect(questPanel.classes.has('projection-closing')).toBe(true);
        commands.forEach(fn => fn({ type: 'TOGGLE_QUEST', at: Date.now() }));
        expect(floating.isWindowVisible(questPanel)).toBe(false);
        quest.onclick();
        expect(questPanel.classes.size).toBe(0);
        expect(questPanel.style.visibility).toBe('visible');
        expect(quest.attributes['aria-expanded']).toBe('true');
        expect(system.attributes['aria-expanded']).toBe('true');
        // A second quest-button press after the animation deadline, but
        // before its suspended timer runs, repairs rather than dismisses.
        const closing = quest.onclick();
        await jest.advanceTimersByTimeAsync(600);
        await closing;
        quest.onclick();
        expect(questPanel.classes.has('projection-opening')).toBe(true);
        jest.setSystemTime(Date.now() + 60000);
        quest.onclick();
        expect(questPanel.classes.has('projection-opening')).toBe(false);
        expect(quest.attributes['aria-expanded']).toBe('true');
        expect(questPanel.style.visibility).toBe('visible');
        await jest.advanceTimersByTimeAsync(3000);
        expect(panels.every(panel => !panel.classes.has('projection-opening') && !panel.classes.has('projection-closing') && panel.style.visibility === 'visible' && !panel.inert)).toBe(true);
        expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    } finally { jest.useRealTimers(); }
});
