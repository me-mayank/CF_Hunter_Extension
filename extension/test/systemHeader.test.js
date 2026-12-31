import { jest } from '@jest/globals';
import { SystemHeader } from '../src/content/components/SystemHeader.js';

// Test the actual header template and event wiring; the CSS grid is shared by
// every main and independent window, not by duplicate per-window implementations.
function makeElement() {
    return {
        style: {},
        setAttribute: jest.fn(),
        attachShadow() {
            const nodes = new Map();
            const get = key => {
                if (!nodes.has(key)) nodes.set(key, { style: {}, setAttribute: jest.fn() });
                return nodes.get(key);
            };
            return { innerHTML: '', querySelector: get, getElementById: get };
        }
    };
}

beforeEach(() => {
    globalThis.document = { createElement: makeElement, dispatchEvent: jest.fn() };
});

test.each([
    ['HUNTER ANALYSIS', {}, 164],
    ['THREAT ANALYSIS', {}, 164],
    ['GATE ANALYSIS', {}, 164],
    ['SYSTEM ALERT', { onInfo: jest.fn() }, 196],
    ['DAILY QUEST', { onClose: jest.fn() }, 26],
    ['SKILLS REQUIRED', { onClose: jest.fn() }, 26],
    ['MONSTER DEFEATED', { onClose: jest.fn(), onInfo: jest.fn() }, 54]
])('centres %s with balanced side tracks and marks the whole header as its drag band', (title, options, sideWidth) => {
    const header = new SystemHeader(title, options);
    const shadow = header.shadowRoot;
    expect(shadow.innerHTML).toContain('--header-side: ' + sideWidth + 'px;');
    expect(shadow.innerHTML).toContain('grid-template-columns: minmax(var(--header-side), 1fr) minmax(0, max-content) minmax(var(--header-side), 1fr)');
    expect(shadow.innerHTML).toMatch(/\.title-container\s*\{[^}]*text-align: center;/);
    expect(shadow.innerHTML).toMatch(/<div class="title-container">\s*<div class="title"><\/div>\s*<\/div>/);
    expect(shadow.querySelector('.title').textContent).toBe(title);
    expect(header.grip).toBe(header.element);
    expect(header.element.setAttribute).toHaveBeenCalledWith('data-system-drag-band', '');
    expect(shadow.innerHTML).toContain('cursor: grab;');
    expect(shadow.innerHTML).toContain('touch-action: none;');
    if (options.onClose) {
        shadow.getElementById('btn-minimize').onclick();
        expect(options.onClose).toHaveBeenCalledTimes(1);
        expect(shadow.getElementById('btn-architect').hidden).toBe(true);
        expect(shadow.innerHTML).toContain('<div class="header-grid">');
    } else {
        expect(shadow.getElementById('btn-architect').hidden).not.toBe(true);
        expect(shadow.innerHTML).toContain('<div class="header-grid has-architect">');
    }
    if (options.onInfo) {
        shadow.getElementById('btn-info').onclick();
        expect(options.onInfo).toHaveBeenCalledTimes(1);
    } else {
        expect(shadow.getElementById('btn-info').hidden).toBe(true);
    }
});

test('header actions use the legible violet foreground while decorative markers retain the original colours', () => {
    const { shadowRoot } = new SystemHeader('THREAT ANALYSIS');
    expect(shadowRoot.innerHTML).toMatch(/\.minimize-btn\s*\{[^}]*color: var\(--sys-text-violet\)/);
    expect(shadowRoot.innerHTML).toMatch(/\.architect-btn\s*\{[^}]*color: var\(--sys-text-violet\)/);
    expect(shadowRoot.innerHTML).toMatch(/\.system-icon\s*\{[^}]*background: var\(--sys-frame-primary\)/);
    expect(shadowRoot.innerHTML).toMatch(/\.control-node\s*\{[^}]*background: var\(--sys-frame-secondary\)/);
});

test('the labelled main header button opens the Architect note locally, without a background popup', () => {
    globalThis.chrome = { runtime: { sendMessage: jest.fn() } };
    globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
    const { shadowRoot } = new SystemHeader('THREAT ANALYSIS');
    expect(shadowRoot.innerHTML).toContain('title="From the Architect" aria-label="Open From the Architect"');
    expect(shadowRoot.innerHTML).toContain('class="system-action architect-btn" type="button"');
    expect(shadowRoot.innerHTML).toContain('<span class="architect-full">FROM THE ARCHITECT</span>');
    expect(shadowRoot.innerHTML).not.toContain('<svg');
    const architect = shadowRoot.getElementById('btn-architect');
    const stopPropagation = jest.fn();
    architect.onclick({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(document.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'hunter-system-architect-note' }));
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    architect.onclick();
    expect(document.dispatchEvent).toHaveBeenCalledTimes(2);
});

test('the Architect button preserves a centred title at compact panel widths, with shared chamfered styling and reduced-motion support', () => {
    const { shadowRoot } = new SystemHeader('MONSTER ANALYSIS');
    const html = shadowRoot.innerHTML;
    expect(html).toContain('container-type: inline-size');
    expect(html).toMatch(/\.architect-btn\s*\{[^}]*width:136px;[^}]*min-height:30px;[^}]*font:400 11px\/1.2 var\(--sys-font-secondary\);/);
    expect(html).toContain('clip-path:polygon(evenodd,');
    expect(html).toContain('background-color:var(--sys-glass-border)');
    expect(html).toContain('background:transparent; border:0; border-radius:0;');
    expect(html).toContain('<span class="architect-short" aria-hidden="true">ARCHITECT</span>');
    expect(html).toContain('@container (max-width:490px)');
    expect(html).toContain('.header-grid.has-architect { --header-side: 104px; }');
    expect(html).toContain('.architect-btn .architect-full { display:none; }');
    expect(html).toContain('.architect-btn .architect-short { display:inline; }');
    expect(html).toContain('@container (max-width:350px)');
    expect(html).toContain('.has-architect .title-container { grid-row:1; grid-column:1 / -1; }');
    expect(html).toContain('.architect-btn:hover::before, .architect-btn:focus-visible::before { background-color:#1EDBFF; }');
    expect(html).toContain('.architect-btn:hover > span, .architect-btn:focus-visible > span { animation:architect-text-glitch .18s steps(2,end); }');
    expect(html).toContain('.architect-btn:hover > span, .architect-btn:focus-visible > span { animation:none; }');
});
