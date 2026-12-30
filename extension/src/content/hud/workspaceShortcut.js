import { toggleWorkspace } from './floatingWindow.js';

// Chrome normally consumes the registered command before it reaches the page.
// Older installs/conflicting shortcuts may only deliver the DOM key event.
export function createWorkspaceShortcutHandler(toggle, now = () => performance.now()) {
    let lastHandled;
    return source => {
        const time = now();
        // Guard against a browser dispatching both paths for one physical key.
        // Repeated deliberate presses through the same path are not debounced.
        if (lastHandled && lastHandled.source !== source && time - lastHandled.time < 150) return;
        lastHandled = { source, time };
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
        if (request.type === 'TOGGLE_HUD') handle('command');
    });
}
