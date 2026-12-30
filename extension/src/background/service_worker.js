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
        const popupUrl = chrome.runtime.getURL('src/popup/popup.html');
        chrome.windows.create({
            url: popupUrl,
            type: 'popup',
            width: 320,
            height: 450,
            focused: true
        });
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
