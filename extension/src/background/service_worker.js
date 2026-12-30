import { getBackendMode } from '../shared/constants.js';
import { getHunter, getStatus, refreshHunter, compareHunters, healthz, syncSubmission, getRewardPreview } from '../api/hunterApiClient.js';

console.log("Hunter System: Service Worker loaded.");

chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
        id: "scan_hunter",
        title: "Scan Target (Hunter System)",
        contexts: ["selection", "link"]
    });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "scan_hunter") {
        const target = info.selectionText || info.linkUrl;
        if (target) {
            chrome.tabs.sendMessage(tab.id, { type: 'UNIVERSAL_SCAN', target });
        }
    }
});

// Status pages in two tabs can observe the same verdict. Keep the notification
// claim across service-worker restarts while leaving retryable sync independent.
async function claimNotification({ handle, id, phase }) {
    return navigator.locks.request('hunter-notifications', async () => {
        const backendMode = await getBackendMode();
        const { notifications = [] } = await chrome.storage.session.get('notifications');
        const key = [backendMode, handle.toLowerCase(), Number(id), phase].join('/');
        if (notifications.includes(key)) return false;
        await chrome.storage.session.set({ notifications: [...notifications.slice(-127), key] });
        return true;
    });
}

// Prefer the same toolbar popup as clicking the extension icon. Older
// Chromium versions and some browser/window configurations cannot open it
// programmatically; in those cases show the exact same page in a popup window.
async function openExtensionPopup(sender) {
    if (typeof chrome.action?.openPopup === 'function') {
        try {
            const windowId = sender.tab?.windowId;
            await chrome.action.openPopup(Number.isInteger(windowId) ? { windowId } : {});
            return { ok: true, mode: 'toolbar' };
        } catch {
            // The same extension popup is available as a standalone window.
        }
    }
    try {
        const popupPath = chrome.runtime.getManifest().action.default_popup;
        await chrome.windows.create({
            url: chrome.runtime.getURL(popupPath),
            type: 'popup',
            width: 340,
            height: 570,
            focused: true
        });
        return { ok: true, mode: 'window' };
    } catch (error) {
        console.warn('Hunter System: could not open extension popup', error);
        return { ok: false, reason: 'POPUP_UNAVAILABLE' };
    }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'CLAIM_NOTIFICATION') {
        claimNotification(request).then(sendResponse, () => sendResponse(false));
        return true;
    }
    if (request.type === 'PREVIEW_REWARD') {
        getRewardPreview(request.handle, request.contest, request.index).then(sendResponse);
        return true;
    }
    if (request.type === 'SYNC_SUBMISSION') {
        syncSubmission(request.handle, request.id).then(sendResponse);
        return true;
    }
    if (request.type === 'GET_HUNTER') {
        getHunter(request.handle).then(sendResponse);
        return true; // Indicates async response
    }
    
    if (request.type === 'GET_STATUS') {
        getStatus(request.handle).then(sendResponse);
        return true;
    }

    if (request.type === 'REFRESH_HUNTER') {
        refreshHunter(request.handle).then(sendResponse);
        return true;
    }

    if (request.type === 'OPEN_POPUP') {
        openExtensionPopup(sender).then(sendResponse);
        return true;
    }

    if (request.type === 'COMPARE_HUNTERS') {
        compareHunters(request.handleA, request.handleB).then(sendResponse);
        return true;
    }

    if (request.type === 'HEALTHZ') {
        healthz().then(sendResponse);
        return true;
    }
});

chrome.commands.onCommand.addListener((command) => {
    if (command === 'toggle_system') {
        chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
            if(tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, { type: 'TOGGLE_HUD' }).catch(() => {});
            }
        });
    }
});
