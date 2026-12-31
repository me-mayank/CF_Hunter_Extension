import { getRewardPreview, saveRewardPreview, hunterRatingFrom, estimateReward } from '../storage/rewardPreview.js';
import { CF_VERDICT_MAPPING } from '../shared/constants.js';
import { getCachedProfile, setCachedProfile } from '../storage/profileCache.js';
import { scrapeLoggedInHandle } from './scrapers/profileScraper.js';
import { scrapeProblem } from './scrapers/problemScraper.js';
import { showSystemWindow, dismissSystemWindow, checkMilestones, reconcileSharedLayouts } from './hud/systemWindows.js';

const storageKey = 'cfHunter.submission.v1';
const sharedAvailable = () => !!chrome.storage?.local;
const sendTracker = (type, handle, fields = {}) => chrome.runtime.sendMessage({ type, handle, ...fields });
const localToken = intent => intent.token || (intent.id ? 'row:' + intent.id : intent.started + ':' + intent.contest + ':' + intent.index);
const isVisible = () => !document.hidden;
const renderedNotices = new Map();
function renderSharedNotice(notice, handle) {
    if (!notice || !isVisible() || notice.handle !== handle) return;
    const signature = JSON.stringify(notice);
    if (renderedNotices.get(notice.key) === signature) return;
    renderedNotices.set(notice.key, signature);
    const acknowledge = async () => {
        let ok;
        try { ok = await sendTracker('TRACKER_ACK', handle, { key: notice.key }); } catch {}
        // Worker errors can return null as well as reject. Retry that receipt
        // on the next local registry read, without reopening the projection.
        if (ok !== true && renderedNotices.get(notice.key) === signature) renderedNotices.delete(notice.key);
    };
    const projection = showSystemWindow(notice.title, notice.message, {
        ...notice.options, key: notice.key, sharedNotice: true, onAcknowledge: acknowledge
    });
    // Locally stored tombstones cover an immediate refresh before an ACK
    // reached the worker. Reconcile the acknowledgement, not the XP.
    if (projection === null) acknowledge();
}
function publishNotice(intent, phase, title, message, options) {
    if (!sharedAvailable()) return showSystemWindow(title, message, options);
    const notice = { key: options.key, phase, title, message, options };
    sendTracker('TRACKER_PUBLISH', intent.handle, { notice })
        .then(ok => { if (!ok && isVisible()) showSystemWindow(title, message, options); })
        .catch(() => { if (isVisible()) showSystemWindow(title, message, options); });
    // The durable registry decides if a dismissed estimate needs correction.
    return true;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const pendingLookups = new WeakMap();
const rowSelector = 'tr[data-submission-id]';
const verdictSelector = '[submissionverdict], .status-verdict-cell, .verdict-cell, .submissionVerdictWrapper, .verdict-format-judged, .verdict-accepted, .verdict-rejected, .verdict-waiting';
const pendingCodes = new Set(['TESTING', 'RUNNING', 'QUEUED', 'IN_QUEUE', 'PENDING', 'PRETESTS_PASSED']);
const visibleVerdicts = [
    [/^wrong answer\b/i, 'WRONG_ANSWER'],
    [/^time limit exceeded\b/i, 'TIME_LIMIT_EXCEEDED'],
    [/^memory limit exceeded\b/i, 'MEMORY_LIMIT_EXCEEDED'],
    [/^runtime error\b/i, 'RUNTIME_ERROR'],
    [/^compilation error\b/i, 'COMPILATION_ERROR'],
    [/^idleness limit exceeded\b/i, 'IDLENESS_LIMIT_EXCEEDED'],
    [/^challenged\b|^hacked\b/i, 'CHALLENGED'],
    [/^skipped\b/i, 'SKIPPED'],
    [/^accepted\b/i, 'OK']
];

function rowId(row) {
    const id = Number(row?.dataset?.submissionId || row?.getAttribute?.('submissionid') ||
        row?.querySelector?.('[submissionid]')?.getAttribute?.('submissionid'));
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function statusRows() {
    const rows = new Set(document.querySelectorAll?.(rowSelector) || []);
    // Some smaller submission tables put the ID on the verdict wrapper
    // (or source link), rather than on the table row.
    for (const node of document.querySelectorAll?.('[submissionid]') || []) {
        const row = node.closest?.('tr');
        if (row && rowId(row)) rows.add(row);
    }
    return [...rows];
}

function findStatusRow(id) {
    return document.querySelector?.('tr[data-submission-id="' + Number(id) + '"]') ||
        statusRows().find(row => rowId(row) === Number(id));
}

function ownsRow(row, handle) {
    const authors = [...(row.querySelectorAll?.('a[href*="/profile/"]') || [])];
    if (authors.length) return authors.some(link => {
        try {
            return new URL(link.href, location.origin).pathname.replace(/\/$/, '').toLowerCase() === '/profile/' + handle;
        } catch { return false; }
    });
    // Only infer ownership for explicitly personal submission tables.
    if (/\/(?:my|mysubmissions)(?:\/|$)/.test(location.pathname || '')) return true;
    const sidebar = row.closest?.('#sidebar');
    const box = row.closest?.('.sidebox, .roundbox');
    const caption = box?.querySelector?.('.caption')?.textContent?.trim().toLowerCase();
    return !!(sidebar && problemPath(location.pathname) &&
        /^(?:last submissions|your (?:last )?submissions|my submissions)$/.test(caption || ''));
}

function problemPath(pathname) {
    const match = pathname?.match(/\/(?:contest|gym)\/(\d+)\/problem\/([^/]+)|\/problemset\/problem\/(\d+)\/([^/]+)/i);
    return match ? { contest: match[1] || match[3], index: (match[2] || match[4]).toUpperCase() } : null;
}

function rowProblems(row) {
    const links = [...(row?.querySelectorAll?.('a[href*="/problem/"]') || [])];
    const problems = links.map(link => {
        try { return problemPath(new URL(link.href, location.origin).pathname); }
        catch { return null; }
    }).filter(Boolean);
    // The current problem's own recent-submissions table may omit a problem link.
    if (!problems.length && problemPath(location.pathname)) problems.push(problemPath(location.pathname));
    return problems;
}

function matchesProblemRow(row, intent) {
    if (!intent.contest && !intent.index) return false;
    return rowProblems(row).some(problem =>
        (!intent.contest || problem.contest === String(intent.contest)) &&
        (!intent.index || problem.index === String(intent.index).toUpperCase()));
}

function fillProblem(intent, problem) {
    if (!problem) return;
    if (!intent.contest && (problem.contest || problem.contestId)) intent.contest = String(problem.contest || problem.contestId);
    if (!intent.index && problem.index) intent.index = problem.index.toUpperCase();
}

function primeRewardPreview(handle, displayHandle) {
    const problem = problemPath(location.pathname);
    if (!problem) return;
    const identity = { handle, ...problem };
    const { rating } = scrapeProblem();
    const alreadySolved = statusRows().some(row =>
        ownsRow(row, handle) && matchesProblemRow(row, identity) && readVerdict(row) === 'OK');
    saveRewardPreview(identity, {
        ...(Number.isFinite(rating) && rating > 0 ? { problemRating: rating } : {}),
        ...(alreadySolved ? { alreadySolved: true } : {})
    });
    // Prepare the numeric estimate before the submission. This does not
    // await, register, or modify the backend. A missing cache can be filled
    // from the read-only preflight or Codeforces itself during problem solving.
    getCachedProfile(displayHandle).then(async profile => {
        const hunterRating = hunterRatingFrom(profile);
        if (hunterRating !== null) {
            saveRewardPreview(identity, { hunterRating });
            return;
        }
        const url = new URL('/api/user.info', location.origin);
        url.searchParams.set('handles', handle);
        const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
        const body = await response.json();
        if (body.status === 'OK' && body.result?.[0]) {
            const rating = body.result[0].rating ?? 0;
            if (Number.isFinite(rating)) saveRewardPreview(identity, { hunterRating: rating });
        }
    }).catch(() => {});
    // Start the read-ahead independently; a cold/offline server never
    // prevents an immediate local preview on AC.
    const cached = getRewardPreview(identity);
    if (cached?.checkedAt && Date.now() - cached.checkedAt < 300000) return;
    chrome.runtime.sendMessage({ type: 'PREVIEW_REWARD', ...identity }).then(response => {
        const data = response?.ok && response.data;
        if (!data || !('alreadySolved' in data)) return;
        saveRewardPreview(identity, {
            ...(Number.isFinite(data.currentRating) ? { hunterRating: data.currentRating } : {}),
            ...(typeof data.alreadySolved === 'boolean' ? { alreadySolved: data.alreadySolved } : {}),
            checkedAt: Date.now()
        });
    }).catch(() => {});
}

function readStoredIntents() {
    try {
        const data = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        return Array.isArray(data) ? data : data ? [data] : [];
    } catch { return []; }
}

function sameIntent(a, b) {
    return a && b && a.handle === b.handle &&
        (a.id && b.id ? a.id === b.id : sharedAvailable() ? localToken(a) === localToken(b) : a.started === b.started);
}

function saveIntent(intent, replace = false) {
    if (!sharedAvailable()) {
        // Graceful single-tab fallback if extension storage is unavailable.
        const previous = readStoredIntents()[0];
        if (replace || !previous || sameIntent(previous, intent)) sessionStorage.setItem(storageKey, JSON.stringify(intent));
        return;
    }
    intent.token ||= localToken(intent);
    const intents = readStoredIntents().filter(previous => !sameIntent(previous, intent));
    intents.push({ ...intent });
    try { sessionStorage.setItem(storageKey, JSON.stringify(intents)); } catch {}
    sendTracker('TRACKER_SAVE', intent.handle, { intent: { ...intent } }).catch(() => {});
}

function clearIntent(intent) {
    intent.finished = true;
    const remaining = readStoredIntents().filter(previous => !sameIntent(previous, intent));
    if (remaining.length) sessionStorage.setItem(storageKey, JSON.stringify(remaining));
    else sessionStorage.removeItem(storageKey);
    if (sharedAvailable()) sendTracker('TRACKER_FINISH', intent.handle, { intent: { ...intent } }).catch(() => {});
}

// Codeforces can replace a verdict span, modify its class, change its text
// node, or update only the submissionverdict attribute.
function watchJudging(callback) {
    const root = document.body || document.querySelector?.('#pageContent');
    if (!root || typeof MutationObserver === 'undefined') return () => {};
    const observer = new MutationObserver(callback);
    observer.observe(root, {
        subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['submissionverdict', 'class', 'data-submission-id', 'submissionid']
    });
    return () => observer.disconnect();
}


export function matchSubmission(rows, intent) {
    return rows.filter(sub =>
        (!intent.afterId || sub.id > intent.afterId) &&
        sub.creationTimeSeconds >= Math.floor(intent.started / 1000) - 1 &&
        sub.creationTimeSeconds <= Math.ceil(intent.started / 1000) + 120 &&
        sub.author?.members?.some(m => m.handle.toLowerCase() === intent.handle) &&
        (!intent.contest || String(sub.problem.contestId) === intent.contest) &&
        (!intent.index || sub.problem.index === intent.index)
    ).sort((a, b) => a.id - b.id)[0];
}

function rememberForm(handle, launch) {
    document.addEventListener('submit', event => {
        const form = event.target;
        if (!form?.querySelector('[name="source"], [name="sourceFile"]') || !form.querySelector('[name="programTypeId"]')) return;
        const path = location.pathname.match(/\/(?:contest|gym)\/(\d+)|\/problemset\/problem\/(\d+)/);
        const combined = form.elements.namedItem('submittedProblemCode')?.value?.trim().match(/^(\d+)([A-Z]\w*)$/i);
        const index = combined?.[2]?.toUpperCase() || form.elements.namedItem('submittedProblemIndex')?.value || location.pathname.match(/\/problem\/(?:\d+\/)?([A-Z]\w*)\/?$/i)?.[1];
        const intent = {
            handle, ...(sharedAvailable() ? { token: crypto.randomUUID() } : {}), started: Date.now(), contest: combined?.[1] || form.elements.namedItem('contestId')?.value || path?.[1] || path?.[2],
            index, rating: scrapeProblem().rating,
            afterId: statusRows().reduce((max, row) => Math.max(max, rowId(row) || 0), 0)
        };
        const preview = getRewardPreview(intent);
        if (!Number.isFinite(intent.rating) && Number.isFinite(preview?.problemRating)) intent.rating = preview.problemRating;
        // Freeze pre-submission solved evidence: a delayed preflight may
        // observe the very solve currently being judged.
        intent.rewardHint = { alreadySolved: preview?.alreadySolved === true, hunterRating: preview?.hunterRating };
        saveIntent(intent, true);
        // Some submissions are handled in-place instead of navigating.
        launch(intent, true);
    }, true);
}

function verdictNodes(row) {
    if (!row) return [];
    if (row.querySelectorAll) return [...row.querySelectorAll(verdictSelector)];
    const node = row.querySelector?.(verdictSelector);
    return node ? [node] : [];
}

function verdictCode(node) {
    return node.getAttribute?.('submissionverdict')?.trim().toUpperCase();
}

export function readVerdict(row) {
    const nodes = verdictNodes(row);
    // Only a recognized final code wins; a stale TESTING attribute must
    // not mask a judged verdict already visible in a nested span.
    for (const node of nodes) {
        const code = verdictCode(node);
        if (code && !pendingCodes.has(code) && Object.hasOwn(CF_VERDICT_MAPPING, code)) return code;
    }
    for (const node of nodes) {
        const text = (node.innerText || node.textContent || '').trim().replace(/\s+/g, ' ');
        for (const [pattern, code] of visibleVerdicts) {
            if (pattern.test(text)) return code;
        }
        if (!text && node.classList?.contains('verdict-accepted')) return 'OK';
    }
    return null;
}

function isPendingRow(row) {
    if (readVerdict(row)) return false;
    return verdictNodes(row).some(node => pendingCodes.has(verdictCode(node)) ||
        node.classList?.contains('verdict-waiting') ||
        /^(?:in queue|queued|testing|running|judging|pretests passed)\b/i.test((node.innerText || node.textContent || '').trim()));
}

async function recentSubmissions(handle, oldestId) {
    if (sharedAvailable()) {
        const rows = await sendTracker('TRACKER_RECENT', handle, { oldestId });
        return Array.isArray(rows) ? rows : [];
    }
    const url = new URL('/api/user.status', location.origin);
    url.search = new URLSearchParams({ handle, from: 1, count: 12 });
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const body = await response.json();
    return body.status === 'OK' ? body.result : [];
}

// Watch the live DOM and run the API fallback independently. An in-flight
// or stale API response cannot delay a verdict that is already on screen.
export function awaitVerdict(intent, allowNewFinal = false) {
    return new Promise(resolve => {
        let done = false;
        let apiTimer;
        let deadline;
        let domTimer;
        let disconnect = () => {};
        let binding = false;
        const rejectedBindings = new Set();
        const bind = (id, callback) => {
            if (done || binding || rejectedBindings.has(id)) return;
            if (!sharedAvailable()) { intent.id = id; saveIntent(intent); callback(); return; }
            binding = true;
            const candidate = { ...intent, id, token: localToken(intent) };
            sendTracker('TRACKER_SAVE', intent.handle, { intent: candidate, bind: true }).then(ok => {
                binding = false;
                if (done) return;
                if (!ok) { rejectedBindings.add(id); return; }
                Object.assign(intent, candidate);
                saveIntent(intent);
                callback();
            }).catch(() => { binding = false; });
        };
        const finish = verdict => {
            if (done) return;
            done = true;
            clearTimeout(apiTimer);
            clearTimeout(deadline);
            clearInterval(domTimer);
            disconnect();
            resolve(verdict);
        };
        const inspectDOM = () => {
            if (done) return;
            if (!intent.id) {
                // Bind only an owned matching new/pending submission, never
                // an arbitrary old final row in status history.
                const row = statusRows()
                    .filter(row => rowId(row) && !rejectedBindings.has(rowId(row)) && rowId(row) > (intent.afterId || 0) &&
                        ownsRow(row, intent.handle) && matchesProblemRow(row, intent) &&
                        (isPendingRow(row) || (allowNewFinal || intent.afterId > 0) && readVerdict(row)))
                    .sort((a, b) => rowId(b) - rowId(a))[0];
                if (row) {
                    bind(rowId(row), inspectDOM);
                    return;
                }
            }
            if (!intent.id) return;
            const row = findStatusRow(intent.id);
            if (row && (!intent.contest || !intent.index)) fillProblem(intent, rowProblems(row)[0]);
            const verdict = readVerdict(row);
            if (verdict) finish(verdict);
        };
        const poll = async () => {
            if (done) return;
            inspectDOM();
            if (done) return;
            const lookup = recentSubmissions(intent.handle, intent.id).catch(() => []);
            pendingLookups.set(intent, lookup);
            const rows = await lookup;
            if (done) return;
            const sub = intent.id ? rows.find(s => s.id === intent.id) :
                matchSubmission(rows.filter(row => !rejectedBindings.has(row.id)), intent);
            const apply = () => {
                fillProblem(intent, sub.problem);
                if (Number.isFinite(sub.problem?.rating)) intent.rating = sub.problem.rating;
                else if (sub.problem && !Number.isFinite(intent.rating)) intent.unrated = true;
                saveIntent(intent);
                inspectDOM();
                if (!done && sub.verdict && !pendingCodes.has(sub.verdict)) finish(sub.verdict);
            };
            if (sub) {
                if (!intent.id) bind(sub.id, apply);
                else apply();
            }
            if (!done) apiTimer = setTimeout(poll, intent.id ? 12000 : 4000);
        };
        disconnect = watchJudging(inspectDOM);
        deadline = setTimeout(() => finish(null), 360000);
        // Also cover DOM implementations that mutate properties without a
        // mutation event. No extra network request is needed.
        domTimer = setInterval(inspectDOM, 1000);
        inspectDOM();
        if (!done) poll();
    });
}

async function claim(intent, phase) {
    if (sharedAvailable()) return true;
    return chrome.runtime.sendMessage({ type: 'CLAIM_NOTIFICATION', handle: intent.handle, id: intent.id, phase });
}

async function track(intent, displayHandle, allowNewFinal) {
    const verdict = intent.verdict || await awaitVerdict(intent, allowNewFinal);
    if (!verdict) return;
    const profilePromise = getCachedProfile(displayHandle).catch(() => null);
    const noticeOptions = { key: 'submission-' + intent.id, submissionNotice: true };
    let receiptSettled = false;
    if (!intent.verdict) {
        const theme = CF_VERDICT_MAPPING[verdict] || CF_VERDICT_MAPPING.UNKNOWN;
        let message = 'No XP earned.';
        const options = { ...noticeOptions, color: theme.color };
        if (verdict === 'OK') {
            const preview = getRewardPreview(intent);
            const input = {
                alreadySolved: intent.rewardHint ? intent.rewardHint.alreadySolved : preview?.alreadySolved,
                problemRating: Number.isFinite(intent.rating) ? intent.rating : preview?.problemRating,
                hunterRating: intent.rewardHint?.hunterRating ?? preview?.hunterRating,
                unrated: intent.unrated === true && !Number.isFinite(intent.rating) && !Number.isFinite(preview?.problemRating)
            };
            let estimate = estimateReward(input);
            if (estimate === null && Number.isFinite(input.problemRating)) {
                // The fallback is a local extension-cache read, not a
                // network request. A prepared estimate skips even this wait.
                input.hunterRating = hunterRatingFrom(await Promise.race([profilePromise, sleep(100).then(() => null)]));
                estimate = estimateReward(input);
            }
            // Show AC immediately even if there is no safe numeric estimate
            // (for example a submission from another tab with no difficulty).
            message = estimate === null ? '' : '+' + estimate + ' XP';
            if (estimate !== null) {
                Object.assign(options, { xp: estimate, detail: input.alreadySolved ? 'Previously defeated' : 'Estimated' });
            }
            if (await claim(intent, 'verdict')) {
                publishNotice(intent, 'verdict', theme.text, message, options);
                if (estimate !== null) intent.predictedXP = estimate;
                else {
                    // No problem-opening snapshot (e.g. status page opened
                    // separately). Render the verdict now, then fill in the
                    // estimate from the live submission metadata if possible.
                    // Reuse any in-flight lookup rather than issuing a second
                    // Codeforces request for a verdict we have just observed.
                    const metadata = pendingLookups.get(intent) || recentSubmissions(intent.handle, intent.id).catch(() => []);
                    Promise.all([profilePromise, metadata]).then(([profile, rows]) => {
                        if (receiptSettled) return;
                        const submission = rows.find(row => row.id === intent.id);
                        const problem = submission?.problem;
                        if (!problem) return;
                        fillProblem(intent, problem);
                        const xp = estimateReward({
                            alreadySolved: input.alreadySolved,
                            hunterRating: input.hunterRating ?? hunterRatingFrom(profile),
                            problemRating: problem.rating,
                            unrated: problem.rating === undefined || problem.rating === null
                        });
                        if (xp === null) return;
                        const result = publishNotice(intent, 'verdict', theme.text, '+' + xp + ' XP',
                            { ...options, xp, detail: input.alreadySolved ? 'Previously defeated' : 'Estimated' });
                        if (result !== null) {
                            intent.predictedXP = xp;
                            saveIntent(intent);
                        }
                    }).catch(() => {});
                }
            }
        } else if (await claim(intent, 'verdict')) {
            publishNotice(intent, 'verdict', theme.text, message, options);
        }
        intent.verdict = verdict;
        saveIntent(intent);
    }
    for (const delay of [0, 2500, 5000, 10000, 20000, 40000, 60000]) {
        if (delay) await sleep(delay);
        const response = await chrome.runtime.sendMessage({ type: 'SYNC_SUBMISSION', handle: intent.handle, id: intent.id,
            questIntent: { contest: intent.contest, index: intent.index, started: intent.started } });
        if (response?.ok) {
            receiptSettled = true;
            const receipt = response.data;
            if (receipt.status === 'VERIFIED' && receipt.id === intent.id) {
                const announce = await claim(intent, 'verified');
                if (receipt.verdict === 'OK') {
                    saveRewardPreview(intent, { alreadySolved: true });
                    const actual = Number(receipt.xp);
                    if (announce) {
                        const result = publishNotice(intent, 'verified', CF_VERDICT_MAPPING.OK.text,
                            actual ? '+' + actual + ' XP' : 'Previously defeated · +0 XP',
                            { ...noticeOptions, xp: actual, color: CF_VERDICT_MAPPING.OK.color,
                                detail: actual ? (receipt.difficultyPending ? 'Difficulty pending · guaranteed XP' : 'Reward confirmed · first solve') : 'Previously defeated' });
                        // Do not reopen an acknowledged estimate if it was
                        // correct. If it was wrong, the correction matters.
                        if (!sharedAvailable() && result === null && Number.isFinite(intent.predictedXP) && intent.predictedXP !== actual) {
                            showSystemWindow('XP CORRECTION', actual ? 'Reward adjusted from +' + intent.predictedXP + ' XP' : 'Previously defeated · estimated XP does not count',
                                { ...noticeOptions, key: noticeOptions.key + '-correction', xp: actual });
                        }
                    }
                } else if (announce && intent.verdict === 'OK') {
                    const result = publishNotice(intent, 'verified', 'VERDICT UPDATED', 'No XP earned.', { ...noticeOptions, color: 'var(--sys-color-danger)' });
                    if (!sharedAvailable() && result === null && intent.predictedXP > 0) {
                        showSystemWindow('XP CORRECTION', 'Verdict changed · estimated XP does not count',
                            { ...noticeOptions, key: noticeOptions.key + '-correction', xp: 0, color: 'var(--sys-color-danger)' });
                    }
                }
                const fresh = await chrome.runtime.sendMessage({ type: sharedAvailable() ? 'TRACKER_PROFILE' : 'GET_HUNTER', handle: intent.handle });
                if (fresh?.ok) {
                    if (announce && (!sharedAvailable() || isVisible())) profilePromise.then(previous => checkMilestones(previous, fresh.data)).catch(() => {});
                    await setCachedProfile(displayHandle, fresh.data);
                }
            } else {
                publishNotice(intent, 'verified', 'REWARD STATUS', 'Submission outside recent verification history.', noticeOptions);
            }
            clearIntent(intent);
            return;
        }
        if (response?.reason === 'NOT_FOUND') {
            receiptSettled = true;
            publishNotice(intent, 'verified', 'HUNTER SYNC', 'Open your Hunter profile to register or check your backend connection.', noticeOptions);
            clearIntent(intent);
            return;
        }
    }
    if (intent.verdict === 'OK' && Number.isFinite(intent.predictedXP)) {
        publishNotice(intent, 'verdict', CF_VERDICT_MAPPING.OK.text, '+' + intent.predictedXP + ' XP',
            { ...noticeOptions, xp: intent.predictedXP, detail: 'Estimated · sync pending', color: CF_VERDICT_MAPPING.OK.color });
    } else {
        publishNotice(intent, 'verdict', 'SYNC PENDING', 'Verification will retry on your next Codeforces page.', noticeOptions);
    }
}

export function startSubmissionTracker() {
    const displayHandle = scrapeLoggedInHandle();
    if (!displayHandle) return;
    const handle = displayHandle.toLowerCase();
    const active = new Set();
    const observedIds = new Set();

    const launch = (intent, allowNewFinal = false) => {
        if (sharedAvailable()) intent.token ||= localToken(intent);
        if ([...active].some(current => sameIntent(current, intent)) || (intent.id && observedIds.has(intent.id))) return;
        active.add(intent);
        if (intent.id) observedIds.add(intent.id);
        saveIntent(intent, true);
        track(intent, displayHandle, allowNewFinal)
            .catch(err => console.warn('Hunter submission sync deferred', err.message))
            .finally(() => {
                active.delete(intent);
                if (intent.id) {
                    if (intent.finished || !sharedAvailable()) observedIds.add(intent.id);
                    else observedIds.delete(intent.id);
                }
                // A timed-out shared tracker is retried by the next registry
                // tick rather than an immediate loop on an unavailable API.
                if (!sharedAvailable() || intent.finished) scanPending();
            });
    };

    const scanPending = () => {
        // Give a saved/form intent first chance to bind to its own row.
        // This also avoids duplicate trackers for a submission of unknown ID.
        if ([...active].some(intent => !intent.id)) return;
        for (const row of statusRows()) {
            const id = rowId(row);
            if (!id || observedIds.has(id) || [...active].some(intent => intent.id === id) ||
                !ownsRow(row, handle) || !isPendingRow(row)) continue;
            const intent = { handle, id, started: Date.now() };
            fillProblem(intent, rowProblems(row)[0]);
            const preview = getRewardPreview(intent);
            intent.rewardHint = { alreadySolved: preview?.alreadySolved === true, hunterRating: preview?.hunterRating };
            launch(intent);
        }
    };

    rememberForm(handle, launch);
    const stored = readStoredIntents().filter(intent => intent.handle === handle &&
        Date.now() - intent.started <= (sharedAvailable() ? 30 * 86400000 : 86400000));
    const intent = stored[0];
    const pending = !!intent;
    // Do not re-check an in-flight submission on the result page and count
    // that exact AC as an earlier solve. The original snapshot is retained.
    const pageProblem = problemPath(location.pathname);
    if (!pending || !pageProblem || (intent.contest && intent.index &&
        (String(intent.contest) !== pageProblem.contest || intent.index.toUpperCase() !== pageProblem.index))) {
        primeRewardPreview(handle, displayHandle);
    }
    if (pending) {
        for (const item of stored) launch(item);
    } else if (sessionStorage.getItem(storageKey)) {
        sessionStorage.removeItem(storageKey);
    }

    if (sharedAvailable()) {
        let recovering = false;
        const recover = async () => {
            if (!isVisible() || recovering) return;
            recovering = true;
            try {
                const state = await sendTracker('TRACKER_LIST', handle, { checkDifficulty: true });
                for (const item of state?.intents || []) {
                    if (!item.finished) launch(item);
                }
                for (const notice of state?.notices || []) renderSharedNotice(notice, handle);
                if (Array.isArray(state?.notices)) reconcileSharedLayouts(state.notices.map(notice => notice.key));
            } catch {}
            finally { recovering = false; }
        };
        chrome.runtime.onMessage.addListener(message => {
            if (message.type === 'TRACKER_NOTICE') renderSharedNotice(message.notice, handle);
            if (message.type === 'TRACKER_DISMISS' && message.handle === handle) { renderedNotices.delete(message.key); dismissSystemWindow(message.key); }
        });
        document.addEventListener('visibilitychange', recover);
        window.addEventListener('focus', recover);
        recover();
        // A lightweight local-state read only; the worker independently
        // throttles network metadata checks to once every five minutes.
        setInterval(recover, 4000);
    }

    // Keep listening after the first submission; status tables can change
    // without a navigation, including when another row starts testing.
    if (/\/(?:status|my|mysubmissions|submissions)(?:\/|$)/.test(location.pathname || '') || problemPath(location.pathname) || statusRows().length) {
        watchJudging(scanPending);
        scanPending();
    }
}
