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
    ['HUNTER ANALYSIS', {}, 54],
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
        expect(shadow.getElementById('btn-support').hidden).toBe(true);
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
    expect(shadowRoot.innerHTML).toMatch(/\.support-btn\s*\{[^}]*color: var\(--sys-text-violet\)/);
    expect(shadowRoot.innerHTML).toMatch(/\.system-icon\s*\{[^}]*background: var\(--sys-frame-primary\)/);
    expect(shadowRoot.innerHTML).toMatch(/\.control-node\s*\{[^}]*background: var\(--sys-frame-secondary\)/);
});

test('the main header diamond opens the Architect note locally, without a background popup', () => {
    globalThis.chrome = { runtime: { sendMessage: jest.fn() } };
    globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
    const { shadowRoot } = new SystemHeader('THREAT ANALYSIS');
    expect(shadowRoot.innerHTML).toContain('title="From the Architect" aria-label="Open From the Architect"');
    const diamond = shadowRoot.getElementById('btn-support');
    const stopPropagation = jest.fn();
    diamond.onclick({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(document.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'hunter-system-architect-note' }));
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    diamond.onclick();
    expect(document.dispatchEvent).toHaveBeenCalledTimes(2);
});
