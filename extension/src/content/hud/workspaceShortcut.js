import { toggleWorkspace } from './floatingWindow.js';

// Chrome normally consumes the registered command before it reaches the page.
// Older installs/conflicting shortcuts may only deliver the DOM key event.
export function createWorkspaceShortcutHandler(toggle, now = () => Date.now()) {
    const recent = [];
    return (source, dispatchedAt = now()) => {
        const arrival = now();
        const time = Number.isFinite(dispatchedAt) ? dispatchedAt : arrival;
        // Pair one browser command with one DOM dispatch of the same physical
        // press, even if the worker/tab query delivered its message late.
        for (let i = recent.length - 1; i >= 0; i--) {
            if (arrival - recent[i].arrival > 2000) recent.splice(i, 1);
        }
        const duplicate = recent.findIndex(event => event.source !== source && Math.abs(time - event.time) < 350);
        if (duplicate !== -1) { recent.splice(duplicate, 1); return; }
        recent.push({ source, time, arrival });
        if (recent.length > 32) recent.shift();
        return toggle();
    };
}

export function isWorkspaceShortcut(event) {
    // Option+S on macOS can produce a special character; code is physical.
    return event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.code === 'KeyS';
}

let registered = false;
export function registerWorkspaceShortcut() {
    if (registered) return;
    registered = true;
    const handle = createWorkspaceShortcutHandler(toggleWorkspace);
    document.addEventListener('keydown', event => {
        if (!isWorkspaceShortcut(event)) return;
        event.preventDefault();
        if (!event.repeat) handle('keyboard');
    }, true);
    chrome.runtime.onMessage.addListener(request => {
        if (request.type === 'TOGGLE_HUD') handle('command', request.at);
    });
}
