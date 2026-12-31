import { getBackendMode } from '../shared/constants.js';
import { getHunter, getStatus, refreshHunter, compareHunters, healthz, syncSubmission, syncSubmissionBatch, getDifficultyRewards, getRewardPreview, getDailyQuest } from '../api/hunterApiClient.js';

import { setCachedProfile } from '../storage/profileCache.js';
import { createArchitectOnboarding } from './architectOnboarding.js';
import { createSupportReminder } from './supportReminder.js';
import { isReminderPage } from '../shared/reminderPolicy.js';
import { createSubmissionRegistry, createSharedStatusLookup, createSyncBatcher } from './submissionRegistry.js';
import { createDailyQuestStore } from './dailyQuest.js';

console.log("Hunter System: Service Worker loaded.");

const architectOnboarding = createArchitectOnboarding(chrome.storage.local,
    (name, fn) => navigator.locks.request(name, fn));
const supportReminder = createSupportReminder(chrome.storage.local,
    (name, fn) => navigator.locks.request(name, fn));
let installInitialization = Promise.resolve();

const registry = createSubmissionRegistry({
    storage: chrome.storage.local,
    withLock: (name, fn) => navigator.locks.request(name, fn)
});
const sharedStatus = createSharedStatusLookup(async (handle, oldestId) => {
    const rows = [];
    // Only page deeper when a known pending submission is older than the
    // current result window. Keep one batched lookup shared across tabs.
    for (let from = 1; from <= 401; from += 100) {
        const url = new URL('https://codeforces.com/api/user.status');
        url.search = new URLSearchParams({ handle, from, count: 100 });
        const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
        const body = await response.json();
        if (body.status !== 'OK' || !Array.isArray(body.result)) throw new Error('Codeforces status unavailable');
        rows.push(...body.result);
        if (!oldestId || body.result.length < 100 || body.result.at(-1).id <= oldestId) break;
        await new Promise(resolve => setTimeout(resolve, 2100));
    }
    return rows;
});
const batchSync = createSyncBatcher(syncSubmissionBatch, syncSubmission);
const dailyQuests = createDailyQuestStore({
    storage: chrome.storage.local,
    withLock: (name, fn) => navigator.locks.request(name, fn),
    requestQuest: getDailyQuest
});
const difficultyChecks = new Map();
const profileRequests = new Map();
async function trackerProfile(mode, handle) {
    const key = mode + '/' + handle;
    const cached = profileRequests.get(key);
    if (cached && Date.now() - cached.at < 2000) return cached.promise;
    const promise = getHunter(handle);
    profileRequests.set(key, { at: Date.now(), promise });
    if (profileRequests.size > 64) profileRequests.delete(profileRequests.keys().next().value);
    return promise;
}

async function notifyForeground(notice) {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true, url: 'https://codeforces.com/*' });
    for (const tab of tabs) await chrome.tabs.sendMessage(tab.id, { type: 'TRACKER_NOTICE', notice }).catch(() => {});
}

async function pullDifficulty(mode, handle) {
    const key = mode + '/' + handle;
    const last = difficultyChecks.get(key);
    if (last && Date.now() - last < 5 * 60000) return;
    difficultyChecks.set(key, Date.now());
    if (difficultyChecks.size > 64) difficultyChecks.delete(difficultyChecks.keys().next().value);
    const response = await getDifficultyRewards(handle, mode);
    if (!response?.ok || !Array.isArray(response.data)) return;
    let newReward = false;
    for (const receipt of response.data) {
        if (!Number.isSafeInteger(receipt.id) || !Number.isFinite(receipt.xp) || receipt.xp <= 0) continue;
        const key = 'difficulty-' + receipt.id;
        let problem = 'Problem';
        try { const [contest, , index] = JSON.parse(receipt.key); problem = contest + '-' + index; } catch {}
        const notice = await registry.publish(mode, handle, { key, phase: 'verified',
            title: '◆ DIFFICULTY REWARD', message: '+' + receipt.xp + ' XP',
            options: { key, xp: receipt.xp, color: 'var(--sys-color-level)', submissionNotice: true,
                detail: problem + (receipt.rating ? ' · Rating ' + receipt.rating : ' · Unrated reward finalized') } });
        if (notice) { newReward = true; await notifyForeground(notice); }
    }
    // One profile refresh for an entire batch of newly surfaced delayed
    // rewards, never one extra request per supplemental notification.
    if (newReward) {
        const fresh = await trackerProfile(mode, handle);
        if (fresh?.ok && await getBackendMode() === mode) await setCachedProfile(handle, fresh.data);
    }
}

async function trackerRequest(request) {
    const mode = await getBackendMode();
    const handle = String(request.handle || '').toLowerCase();
    if (!/^[a-z0-9_.-]{1,24}$/i.test(handle)) return null;
    switch (request.type) {
    case 'TRACKER_SAVE': return registry.save(mode, handle, request.intent, request.bind);
    case 'TRACKER_FINISH': return registry.finish(mode, handle, request.intent);
    case 'TRACKER_LIST': {
        // Metadata refresh is detached from the foreground tracker; it cannot
        // delay a live verdict or the restoration of local notifications.
        if (request.checkDifficulty) pullDifficulty(mode, handle).catch(() => {});
        return registry.list(mode, handle);
    }
    case 'TRACKER_PROFILE': return trackerProfile(mode, handle);
    case 'TRACKER_RECENT': return sharedStatus(handle, request.oldestId);
    case 'TRACKER_PUBLISH': {
        const notice = await registry.publish(mode, handle, request.notice);
        if (notice) await notifyForeground(notice);
        // Count independently of whether a replay produced a new registry
        // entry. The bounded reminder store deduplicates the submission ID.
        await supportReminder.noteVerifiedSolve(mode, request.notice).catch(() => {});
        return true;
    }
    case 'TRACKER_ACK': {
        await registry.acknowledge(mode, handle, request.key);
        const tabs = await chrome.tabs.query({ url: 'https://codeforces.com/*' });
        for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: 'TRACKER_DISMISS', handle, key: request.key }).catch(() => {});
        return true;
    }
    default: return null;
    }
}


chrome.runtime.onInstalled.addListener(details => {
    installInitialization = Promise.all([
        architectOnboarding.install(details?.reason).catch(error => {
            console.warn('Hunter System: architect onboarding initialization failed', error);
        }),
        supportReminder.initialize().catch(() => {})
    ]);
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
    if (request.type === 'CLAIM_ARCHITECT_WELCOME') {
        installInitialization.then(() => architectOnboarding.claim()).then(sendResponse, () => sendResponse(false));
        return true;
    }
    if (request.type === 'CLAIM_SUPPORT_REMINDER' || request.type === 'SNOOZE_SUPPORT_REMINDER') {
        const respond = async () => {
            await installInitialization;
            if (!isReminderPage(sender.url || sender.tab?.url, request.problemRating) || await getBackendMode() !== 'production') return false;
            if (request.type === 'SNOOZE_SUPPORT_REMINDER') return supportReminder.snooze();
            if (sender.tab?.active !== true) return false;
            return supportReminder.claim();
        };
        respond().then(sendResponse, () => sendResponse(false));
        return true;
    }
    if (request.type?.startsWith('TRACKER_')) {
        trackerRequest(request).then(sendResponse, () => sendResponse(null));
        return true;
    }
    if (request.type === 'CLAIM_NOTIFICATION') {
        claimNotification(request).then(sendResponse, () => sendResponse(false));
        return true;
    }
    if (request.type === 'PREVIEW_REWARD') {
        getRewardPreview(request.handle, request.contest, request.index).then(sendResponse);
        return true;
    }
    if (request.type === 'GET_DAILY_QUEST') {
        const handle = String(request.handle || '').toLowerCase();
        if (!/^[a-z0-9_.-]{1,24}$/.test(handle)) { sendResponse(null); return; }
        getBackendMode().then(mode => request.mode === mode ? dailyQuests.get(mode, handle) : null).then(sendResponse, () => sendResponse(null));
        return true;
    }
    if (request.type === 'SYNC_SUBMISSION') {
        getBackendMode().then(async mode => {
            const result = await batchSync(mode, request.handle, request.id);
            // Reuse the existing authoritative receipt. No additional engine
            // calls or reward mutations for daily quest completion.
            if (result?.ok && request.questIntent) {
                await dailyQuests.noteVerified(mode, request.handle, { ...request.questIntent, id: request.id }, result.data).catch(() => {});
            }
            return result;
        }).then(sendResponse, () => sendResponse({ ok: false, reason: 'UNREACHABLE' }));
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

chrome.commands.onCommand.addListener((command, tab) => {
    const type = command === 'toggle_system' ? 'TOGGLE_HUD' : command === 'toggle_quest' ? 'TOGGLE_QUEST' : null;
    if (!type) return;
    // Capture the dispatch time before the asynchronous tab lookup, so the
    // content-side de-duplication does not depend on message latency.
    const at = Date.now();
    const send = target => {
        if (Number.isInteger(target?.id)) chrome.tabs.sendMessage(target.id, { type, at }).catch(() => {});
    };
    if (Number.isInteger(tab?.id)) send(tab);
    else chrome.tabs.query({ active: true, lastFocusedWindow: true }, tabs => send(tabs[0]));
});
