import { jest } from '@jest/globals';
import { readFileSync, existsSync } from 'node:fs';
import { SYSTEM_FONT_STACK, systemTokens, ensureSystemFont } from '../src/content/components/sharedStyles.js';
import { getInfoDefinition } from '../src/content/hud/infoCatalog.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('all shadow-root UI typography uses the bundled SYSTEM face, including native controls', () => {
    expect(systemTokens).toContain('--sys-font-family: ' + SYSTEM_FONT_STACK + ';');
    expect(systemTokens).toContain('--sys-font-primary: var(--sys-font-family);');
    expect(systemTokens).toContain('--sys-font-secondary: var(--sys-font-family);');
    expect(systemTokens).toContain('font-family: var(--sys-font-family);');
    expect(systemTokens).toMatch(/button, input, select, textarea\s*\{[^}]*font: inherit;/);
    expect(systemTokens).not.toMatch(/Orbitron|Rajdhani|Exo 2/);
    expect(read('src/content/components/SystemHeader.js')).not.toContain('font-family: monospace;');
    expect(read('src/content/hud/systemNavigation.js')).toContain('font:700 13px ${SYSTEM_FONT_STACK};');
});

test('the document registers the bundled font exactly once, without loading a remote font', () => {
    const nodes = new Map();
    const appendChild = jest.fn(node => nodes.set(node.id, node));
    globalThis.document = { getElementById: id => nodes.get(id), createElement: () => ({}), head: { appendChild } };
    globalThis.chrome = { runtime: { getURL: path => 'chrome-extension://test/' + path } };
    ensureSystemFont();
    ensureSystemFont();
    expect(appendChild).toHaveBeenCalledTimes(1);
    expect(nodes.get('hunter-system-font').textContent).toContain("font-family: 'Share Tech Mono'");
    expect(nodes.get('hunter-system-font').textContent).toContain('chrome-extension://test/assets/fonts/ShareTechMono.ttf');
    expect(nodes.get('hunter-system-font').textContent).not.toContain('https://');
    expect(existsSync(new URL('../assets/fonts/ShareTechMono.ttf', import.meta.url))).toBe(true);
});

test.each(['src/popup/popup.html', 'options/options.html'])('%s loads the common packaged stylesheet and consistent font stack', path => {
    const html = read(path);
    const stylesheet = html.match(/<link rel="stylesheet" href="([^"]+)">/)[1];
    const resolved = new URL(stylesheet, new URL('../' + path, import.meta.url));
    expect(resolved.href).toBe(new URL('../assets/fonts/system.css', import.meta.url).href);
    const css = readFileSync(resolved, 'utf8');
    expect(css).toContain('--sys-font-family: ' + SYSTEM_FONT_STACK + ';');
    expect(css).toContain("src: url('./ShareTechMono.ttf')");
    expect(css).toMatch(/button, input, select, textarea\s*\{[^}]*font: inherit;/);
    expect(html).not.toContain('@font-face');
    expect(html).toContain('font-family: var(--sys-font-family)');
});

test('both payment links have only the feature-focused label and the same Razorpay destination', () => {
    const destination = 'https://pages.razorpay.com/SupportCFHunterSystemExtension';
    for (const html of [getInfoDefinition('FROM THE ARCHITECT').message, read('src/popup/popup.html')]) {
        expect(html).toContain('href="' + destination + '"');
        expect(html).toContain('>Want more features?</a>');
        expect(html).not.toMatch(/FUEL THE SYSTEM|SUPPORT DEVELOPMENT|Support System|Optional contribution via Razorpay/);
        expect(html).toContain('title="Opens the Razorpay contribution page"');
    }
});
