import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
let onMessage, onCommand;
const openPopup = jest.fn();
const createWindow = jest.fn();
const getURL = jest.fn(path => 'chrome-extension://hunter/' + path);
const event = { addListener: jest.fn() };
globalThis.chrome = {
    storage: { local: {} },
    action: { openPopup },
    windows: { create: createWindow },
    runtime: {
        onInstalled: event,
        onMessage: { addListener: cb => { onMessage = cb; } },
        getManifest: () => manifest,
        getURL
    },
    contextMenus: { onClicked: event },
    commands: { onCommand: { addListener: fn => { onCommand = fn; } } }
};
await import('../src/background/service_worker.js');

beforeEach(() => {
    globalThis.chrome.action = { openPopup };
    openPopup.mockReset().mockResolvedValue(undefined);
    createWindow.mockReset().mockResolvedValue({ id: 42 });
    getURL.mockClear();
});

function requestPopup(sender = { tab: { windowId: 9 } }) {
    return new Promise(resolve => {
        // Returning true keeps the response channel open for the async API.
        expect(onMessage({ type: 'OPEN_POPUP' }, sender, resolve)).toBe(true);
    });
}

test('the legacy popup message opens the native extension action popup in the originating browser window', async () => {
    expect(await requestPopup()).toEqual({ ok: true, mode: 'toolbar' });
    expect(openPopup).toHaveBeenCalledWith({ windowId: 9 });
    expect(createWindow).not.toHaveBeenCalled();
});

test.each(['unsupported', 'rejected'])('opens the same manifest popup when the native API is %s', async mode => {
    if (mode === 'unsupported') globalThis.chrome.action = {};
    else openPopup.mockRejectedValueOnce(new Error('Popup not available'));
    expect(await requestPopup()).toEqual({ ok: true, mode: 'window' });
    expect(getURL).toHaveBeenCalledWith(manifest.action.default_popup);
    expect(createWindow).toHaveBeenCalledWith(expect.objectContaining({
        url: 'chrome-extension://hunter/' + manifest.action.default_popup,
        type: 'popup', focused: true
    }));
});

test('returns an explicit failure instead of leaving the content script waiting when both paths fail', async () => {
    openPopup.mockRejectedValueOnce(new Error('Native popup unavailable'));
    createWindow.mockRejectedValueOnce(new Error('Window unavailable'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
        expect(await requestPopup()).toEqual({ ok: false, reason: 'POPUP_UNAVAILABLE' });
    } finally { warn.mockRestore(); }
});

test('manifest declares a separate Option/Alt+Q quest command and routes it only to the active tab', () => {
    expect(manifest.commands.toggle_quest.suggested_key).toEqual({ default:'Alt+Q', mac:'Alt+Q' });
    expect(manifest.commands.toggle_system.suggested_key).toEqual({ default:'Alt+S', mac:'Alt+S' });
    const sendMessage = jest.fn().mockResolvedValue(undefined);
    const query = jest.fn((options, cb) => cb([{ id:52 }]));
    globalThis.chrome.tabs = { sendMessage, query };
    onCommand('toggle_quest', { id:17 });
    expect(sendMessage).toHaveBeenLastCalledWith(17, { type:'TOGGLE_QUEST', at:expect.any(Number) });
    expect(query).not.toHaveBeenCalled();
    onCommand('toggle_system');
    expect(query).toHaveBeenCalledWith({ active:true, lastFocusedWindow:true }, expect.any(Function));
    expect(sendMessage).toHaveBeenLastCalledWith(52, { type:'TOGGLE_HUD', at:expect.any(Number) });
    onCommand('unrelated', { id:19 });
    expect(sendMessage).toHaveBeenCalledTimes(2);
});
