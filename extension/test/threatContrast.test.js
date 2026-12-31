import { jest } from '@jest/globals';
import { systemTokens } from '../src/content/components/sharedStyles.js';
import { renderManaGauge } from '../src/content/components/ManaGauge.js';

const showSkillsRequiredInfo = jest.fn();
jest.unstable_mockModule('../src/content/hud/systemWindows.js', () => ({ showSkillsRequiredInfo }));
const { MonsterAnalysis } = await import('../src/content/components/MonsterAnalysis.js');
const { GateAnalysis } = await import('../src/content/components/GateAnalysis.js');

function colorToken(name) {
    return systemTokens.match(new RegExp(name + ':\\s*(#[0-9a-f]{6})', 'i'))[1];
}
function luminance(hex) {
    const rgb = hex.slice(1).match(/../g).map(part => parseInt(part, 16) / 255);
    const linear = rgb.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}
function contrastRatio(a, b) {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
}

test('violet foreground meets 4.5:1 contrast over the existing glass on a white page without changing frame purple', () => {
    expect(colorToken('--sys-frame-primary')).toBe('#9D00FF');
    expect(systemTokens).toContain('--sys-glass-bg: rgba(10, 10, 15, 0.75)');
    // Glass composited over white, before the darker gradient overlay.
    const brightGlass = '#47474B';
    expect(contrastRatio(colorToken('--sys-text-violet'), brightGlass)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colorToken('--sys-text-violet'), brightGlass))
        .toBeGreaterThan(contrastRatio(colorToken('--sys-frame-primary'), brightGlass) * 2);
});

function makeElement() {
    const nodes = new Map();
    const get = selector => {
        if (!nodes.has(selector)) {
            nodes.set(selector, {
                style: {},
                getAttribute: attr => attr === 'data-info' ? 'skills' : null,
                setAttribute: jest.fn(), addEventListener: jest.fn(), appendChild: jest.fn()
            });
        }
        return nodes.get(selector);
    };
    return {
        style: {},
        setAttribute: jest.fn(),
        attachShadow: () => ({
            innerHTML: '', getElementById: get, querySelector: get,
            querySelectorAll: selector => selector === '.sys-info-btn' ? [get(selector)] : []
        })
    };
}

test('Threat Analysis applies brighter purple to classifications, skills, and Mana number, while preserving skill and danger semantics', () => {
    jest.useFakeTimers();
    globalThis.document = { createElement: makeElement };
    try {
        const monster = new MonsterAnalysis();
        monster.setData(
            { rating: 1800, name: 'Test monster', id: '1A', tags: ['math', 'trees', 'dp'] },
            { manaPower: 1533, peakManaPower: 1533 },
            { threatLabel: 'Catastrophic', threatColor: '#FF2F6E', threatGlow: 'rgba(255,47,110,.4)' }
        );
        const html = monster.shadowRoot.innerHTML;
        expect(html).toMatch(/\.monster-class, \.skills-heading\s*\{[^}]*color: var\(--sys-text-violet\)/);
        expect(html).toMatch(/class="monster-class anim-seq delay-2"[^>]*>\s*Arch Demon \(1800\)/i);
        expect(html).toMatch(/class="sys-section-header skills-heading[^>]*>SKILLS REQUIRED/);
        expect(html).toMatch(/\.sys-info-btn\s*\{[^}]*color: var\(--sys-text-violet\)/);
        expect(html).toContain('<button type="button" class="sys-info-btn" data-info="skills"');
        expect(html).toContain('--sys-mana-value: var(--sys-text-violet)');
        expect(html).toContain('color: var(--sys-mana-value, var(--sys-color-mana))');
        expect(html).toContain('background: var(--sys-color-mana)');
        expect(html).toContain('color: #C2B2FF');
        expect(html).toContain('color: #38e1ff');
        expect(html).toContain('color: #3ea6ff');
        expect(html).toContain('color: #FF2F6E');
        const [[event, callback]] = monster.shadowRoot.querySelector('.sys-info-btn').addEventListener.mock.calls;
        expect(event).toBe('click');
        callback({ stopPropagation: jest.fn() });
        expect(showSkillsRequiredInfo).toHaveBeenCalledTimes(1);
        expect(renderManaGauge(1533, 1533, 'var(--sys-color-mana)')).toContain('background: var(--sys-color-mana)');
    } finally {
        jest.clearAllTimers();
        jest.useRealTimers();
    }
});

test('a fully loaded Gate Analysis mounts the same draggable header as other projections', () => {
    jest.useFakeTimers();
    globalThis.document = { createElement: makeElement };
    globalThis.window = {};
    try {
        const gate = new GateAnalysis();
        gate.setData({ durationSeconds:7200 }, { classification:'Rated Gate',
            classificationObj:{ tier:1, color:'#1EDBFF' }, status:'FINISHED', gateName:'Training Gate' });
        expect(gate.shadowRoot.innerHTML).toContain('id="header-container"');
        const header = gate.shadowRoot.getElementById('header-container').appendChild.mock.calls[0][0];
        expect(header.setAttribute).toHaveBeenCalledWith('data-system-drag-band', '');
        expect(header.attachShadow).toBeDefined();
    } finally {
        jest.clearAllTimers();
        jest.useRealTimers();
    }
});
