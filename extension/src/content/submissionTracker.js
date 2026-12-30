import { rewardXP } from '../runtime/rewardXP.js';
import { CF_VERDICT_MAPPING } from '../shared/constants.js';
import { getCachedProfile, setCachedProfile } from '../storage/profileCache.js';
import { scrapeLoggedInHandle } from './scrapers/profileScraper.js';
import { scrapeProblem } from './scrapers/problemScraper.js';
import { showSystemWindow, checkMilestones } from './hud/systemWindows.js';

const storageKey = 'cfHunter.submission.v1';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function matchSubmission(rows, intent) {
    return rows.filter(sub =>
        sub.creationTimeSeconds >= Math.floor(intent.started / 1000) - 1 &&
        sub.creationTimeSeconds <= Math.ceil(intent.started / 1000) + 120 &&
        sub.author?.members?.some(m => m.handle.toLowerCase() === intent.handle) &&
        (!intent.contest || String(sub.problem.contestId) === intent.contest) &&
        (!intent.index || sub.problem.index === intent.index)
    ).sort((a, b) => a.id - b.id)[0];
}

function rememberForm(handle) {
    document.addEventListener('submit', event => {
        const form = event.target;
        if (!form.querySelector('[name="source"], [name="sourceFile"]') || !form.querySelector('[name="programTypeId"]')) return;
        const path = location.pathname.match(/\/(?:contest|gym)\/(\d+)|\/problemset\/problem\/(\d+)/);
        const combined = form.elements.namedItem('submittedProblemCode')?.value?.trim().match(/^(\d+)([A-Z]\w*)$/i);
        const index = combined?.[2]?.toUpperCase() || form.elements.namedItem('submittedProblemIndex')?.value || location.pathname.match(/\/problem\/(?:\d+\/)?([A-Z]\w*)\/?$/i)?.[1];
        const intent = { handle, started: Date.now(), contest: combined?.[1] || form.elements.namedItem('contestId')?.value || path?.[1] || path?.[2], index, rating: scrapeProblem().rating };
        sessionStorage.setItem(storageKey, JSON.stringify(intent));
    }, true);
}

export function readVerdict(row) {
    const cell = row?.querySelector('[submissionverdict], .verdict-accepted, .verdict-rejected, .verdict-waiting');
    const value = cell?.getAttribute('submissionverdict')?.toUpperCase();
    if (Object.hasOwn(CF_VERDICT_MAPPING, value) && value !== 'TESTING') return value;
    if (cell?.classList.contains('verdict-accepted') || cell?.querySelector('.verdict-accepted')) return 'OK';
    return null;
}

async function recentSubmissions(handle) {
    const url = new URL('/api/user.status', location.origin);
    url.search = new URLSearchParams({ handle, from: 1, count: 12 });
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const body = await response.json();
    return body.status === 'OK' ? body.result : [];
}

async function awaitVerdict(intent) {
    let nextLookup = 0;
    for (let i = 0; i < 360; i++) {
        if (intent.id) {
            const row = document.querySelector('tr[data-submission-id="' + Number(intent.id) + '"]');
            const verdict = readVerdict(row);
            if (verdict) return verdict;
        }
        if (Date.now() >= nextLookup) {
            nextLookup = Date.now() + (intent.id ? 12000 : 4000);
            const rows = await recentSubmissions(intent.handle).catch(() => []);
            const sub = intent.id ? rows.find(s => s.id === intent.id) : matchSubmission(rows, intent);
            if (sub) {
                intent.id = sub.id;
                intent.rating = sub.problem.rating || intent.rating;
                sessionStorage.setItem(storageKey, JSON.stringify(intent));
                if (sub.verdict && sub.verdict !== 'TESTING') return sub.verdict;
            }
        }
        await sleep(1000);
    }
}

async function claim(intent, phase) {
    return chrome.runtime.sendMessage({ type: 'CLAIM_NOTIFICATION', handle: intent.handle, id: intent.id, phase });
}

async function track(intent, displayHandle) {
    const verdict = intent.verdict || await awaitVerdict(intent);
    if (!verdict) return;
    const profile = await getCachedProfile(displayHandle);
    const key = 'submission-' + intent.id;
    if (!intent.verdict) {
        const theme = CF_VERDICT_MAPPING[verdict] || CF_VERDICT_MAPPING.UNKNOWN;
        let message = 'No XP earned.';
        const options = { key, color: theme.color };
        if (verdict === 'OK') {
            options.submissionReward = true;
            const estimate = Number.isFinite(profile?.currentRating) && intent.rating
                ? rewardXP(intent.rating, profile.currentRating) : null;
            message = estimate !== null ? 'Estimated +' + estimate + ' XP · verifying first solve' : 'Verifying first-solve XP…';
            if (estimate !== null) Object.assign(options, { xp: estimate, detail: 'Estimated · verifying first solve' });
        }
        if (await claim(intent, 'verdict')) showSystemWindow(theme.text, message, options);
        intent.verdict = verdict;
        sessionStorage.setItem(storageKey, JSON.stringify(intent));
    }
    for (const delay of [0, 2500, 5000, 10000, 20000, 40000, 60000]) {
        if (delay) await sleep(delay);
        const response = await chrome.runtime.sendMessage({ type: 'SYNC_SUBMISSION', handle: intent.handle, id: intent.id });
        if (response?.ok) {
            const receipt = response.data;
            if (receipt.status === 'VERIFIED' && receipt.id === intent.id) {
                const announce = await claim(intent, 'verified');
                if (announce && receipt.verdict === 'OK') {
                    showSystemWindow(CF_VERDICT_MAPPING.OK.text,
                        receipt.xp ? '+' + Number(receipt.xp) + ' XP' : 'Previously defeated · +0 XP',
                        { key, xp: Number(receipt.xp), submissionReward: true, color: CF_VERDICT_MAPPING.OK.color,
                            detail: receipt.xp ? 'Reward confirmed · first solve' : 'Previously defeated' });
                } else if (announce && intent.verdict === 'OK') {
                    showSystemWindow('VERDICT UPDATED', 'No XP earned.', { key, color: 'var(--sys-color-danger)' });
                }
                const fresh = await chrome.runtime.sendMessage({ type: 'GET_HUNTER', handle: intent.handle });
                if (fresh?.ok) {
                    if (announce) checkMilestones(profile, fresh.data);
                    await setCachedProfile(displayHandle, fresh.data);
                }
            } else {
                showSystemWindow('REWARD STATUS', 'Submission outside recent verification history.', { key });
            }
            sessionStorage.removeItem(storageKey);
            return;
        }
        if (response?.reason === 'NOT_FOUND') {
            showSystemWindow('HUNTER SYNC', 'Open your Hunter profile to register or check your backend connection.', { key });
            sessionStorage.removeItem(storageKey);
            return;
        }
    }
    showSystemWindow('SYNC PENDING', 'Verification will retry on your next Codeforces page.', { key });
}

export function startSubmissionTracker() {
    const displayHandle = scrapeLoggedInHandle();
    if (!displayHandle) return;
    const handle = displayHandle.toLowerCase();
    rememberForm(handle);
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) {
        // Also follow live judging on an already-open status page. Bind only
        // to an owned, pending row so opening history never replays rewards.
        if (!/\/(?:status|my|mysubmissions|submissions)(?:\/|$)/.test(location.pathname)) return;
        const observePending = () => {
            for (const cell of document.querySelectorAll('[submissionverdict="TESTING"], .verdict-waiting')) {
                const row = cell.closest('tr[data-submission-id]');
                const ownsRow = row && [...row.querySelectorAll('a[href*="/profile/"]')].some(
                    link => new URL(link.href).pathname.toLowerCase() === '/profile/' + handle
                );
                if (!ownsRow) continue;
                const intent = { handle, id: Number(row.dataset.submissionId), started: Date.now() };
                if (!Number.isSafeInteger(intent.id) || intent.id <= 0) continue;
                observer.disconnect();
                sessionStorage.setItem(storageKey, JSON.stringify(intent));
                track(intent, displayHandle).catch(err => console.warn('Hunter submission sync deferred', err.message));
                return;
            }
        };
        const observer = new MutationObserver(observePending);
        const table = document.querySelector('.status-frame-datatable') || document.querySelector('#pageContent');
        if (table) observer.observe(table, { subtree: true, childList: true, attributes: true, attributeFilter: ['submissionverdict'] });
        observePending();
        return;
    }
    let intent;
    try {
        intent = JSON.parse(raw);
    } catch {
        sessionStorage.removeItem(storageKey);
        return;
    }
    if (!intent || intent.handle !== handle || Date.now() - intent.started > 86400000) {
        sessionStorage.removeItem(storageKey);
        return;
    }
    track(intent, displayHandle).catch(err => console.warn('Hunter submission sync deferred', err.message));
}
