import { jest } from '@jest/globals';

const showSystemWindow = jest.fn();
const cached = { currentRating: 1200, hunterLevel: 8 };
const fresh = { currentRating: 1200, hunterLevel: 9 };
const setCachedProfile = jest.fn();
const getCachedProfile = jest.fn(async () => cached);
jest.unstable_mockModule('../src/content/hud/systemWindows.js', () => ({ showSystemWindow, dismissSystemWindow: jest.fn(), checkMilestones: jest.fn(), reconcileSharedLayouts: jest.fn() }));
jest.unstable_mockModule('../src/storage/profileCache.js', () => ({ getCachedProfile, setCachedProfile }));
jest.unstable_mockModule('../src/content/scrapers/profileScraper.js', () => ({ scrapeLoggedInHandle: () => 'Mayank' }));
const { startSubmissionTracker, matchSubmission, readVerdict } = await import('../src/content/submissionTracker.js');
const { rewardXP } = await import('../src/runtime/rewardXP.js');
const { getRewardPreview, saveRewardPreview } = await import('../src/storage/rewardPreview.js');
const sample = {
    id: 12, creationTimeSeconds: 200, verdict: 'OK',
    author: { members: [{ handle: 'Mayank' }] },
    problem: { contestId: 1, index: 'A1', rating: 1600 }
};

test('binds only a new matching submission by the signed-in hunter', () => {
    const intent = { handle: 'mayank', contest: '1', index: 'A1', started: 200000 };
    const wrong = [
        { ...sample, creationTimeSeconds: 195 },
        { ...sample, author: { members: [{ handle: 'Someone' }] } },
        { ...sample, problem: { ...sample.problem, index: 'A' } }
    ];
    expect(matchSubmission(wrong, intent)).toBeUndefined();
    expect(matchSubmission([sample, ...wrong], intent)).toBe(sample);
    expect(rewardXP(1600, 1200)).toBe(200);
    expect(rewardXP(3000, 800)).toBe(500);
});

test('pending DOM verdict is silent and a final verdict is recognized', () => {
    const row = verdict => ({ querySelector: () => ({
        getAttribute: () => verdict, classList: { contains: () => false }, querySelector: () => null
    }) });
    expect(readVerdict(row('TESTING'))).toBeNull();
    expect(readVerdict(row('TIME_LIMIT_EXCEEDED'))).toBe('TIME_LIMIT_EXCEEDED');
    expect(readVerdict(row('OK'))).toBe('OK');
});

test.each([
    ['OK', 200, '+200 XP'],
    ['OK', 0, 'Previously defeated · +0 XP'],
    ['TIME_LIMIT_EXCEEDED', 0, 'No XP earned.']
])('reconciles %s with authoritative reward %i', async (verdict, xp, message) => {
    showSystemWindow.mockClear();
    setCachedProfile.mockClear();
    const intent = { handle: 'mayank', started: Date.now(), contest: '1', index: 'A1' };
    const data = new Map([['cfHunter.submission.v1', JSON.stringify(intent)]]);
    globalThis.sessionStorage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
    globalThis.document = { addEventListener: jest.fn(), querySelector: () => null };
    globalThis.location = { origin: 'https://codeforces.com' };
    globalThis.fetch = async () => ({ json: async () => ({ status: 'OK', result: [{ ...sample, verdict, creationTimeSeconds: Math.floor(intent.started / 1000) }] }) });
    const sendMessage = jest.fn(async req => {
        if (req.type === 'CLAIM_NOTIFICATION') return true;
        if (req.type === 'GET_HUNTER') return { ok: true, data: fresh };
        return { ok: true, data: { status: 'VERIFIED', id: 12, xp, verdict } };
    });
    globalThis.chrome = { runtime: { sendMessage } };
    startSubmissionTracker();
    await new Promise(resolve => setImmediate(resolve));
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'SYNC_SUBMISSION', handle: 'mayank', id: 12, questIntent: expect.objectContaining({ contest: '1', index: 'A1', started: expect.any(Number) }) }));
    expect(showSystemWindow.mock.calls.at(-1)[1]).toBe(message);
    expect(showSystemWindow.mock.calls[0][2]).toMatchObject({ key: 'submission-12', submissionNotice: true });
    if (verdict === 'OK') {
        expect(showSystemWindow.mock.calls[0][1]).toBe('+200 XP');
        expect(showSystemWindow.mock.calls[0][2]).toMatchObject({ key: 'submission-12', xp: 200, detail: 'Estimated', submissionNotice: true });
        expect(showSystemWindow.mock.calls.at(-1)[2]).toMatchObject({ key: 'submission-12', xp, submissionNotice: true });
    }
    expect(setCachedProfile).toHaveBeenCalledWith('Mayank', fresh);
    expect(data.has('cfHunter.submission.v1')).toBe(false);
});

// Fixtures reproduce the live judging transition without a real Codeforces
// network connection. The API deliberately never resolves: the notification
// must be driven by the changed DOM, not by polling or a page refresh.
function livePage({ rows = [], intent, pathname = '/contest/1/my' } = {}) {
    showSystemWindow.mockClear();
    setCachedProfile.mockClear();
    const observers = new Set();
    const listeners = new Map();
    const data = new Map(intent ? [['cfHunter.submission.v1', JSON.stringify(intent)]] : []);
    const root = {};
    globalThis.sessionStorage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
    globalThis.location = { origin: 'https://codeforces.com', pathname };
    globalThis.window = { location: { href: 'https://codeforces.com' + pathname } };
    globalThis.document = {
        body: root,
        addEventListener: (type, callback) => listeners.set(type, callback),
        querySelectorAll: selector => selector === 'tr[data-submission-id]' ? rows : [],
        querySelector: selector => {
            if (selector === '#pageContent') return root;
            const match = selector.match(/^tr\[data-submission-id="(\d+)"\]$/);
            return match ? rows.find(row => row.dataset.submissionId === match[1]) || null : null;
        }
    };
    globalThis.MutationObserver = class {
        constructor(callback) { this.callback = callback; }
        observe(_root, options) { this.options = options; observers.add(this); }
        disconnect() { observers.delete(this); }
    };
    globalThis.fetch = jest.fn(() => new Promise(() => {}));
    const sendMessage = jest.fn(async req => {
        if (req.type === 'CLAIM_NOTIFICATION') return true;
        if (req.type === 'GET_HUNTER') return { ok: true, data: fresh };
        return { ok: true, data: { status: 'VERIFIED', id: req.id, xp: 0, verdict: 'WRONG_ANSWER' } };
    });
    globalThis.chrome = { runtime: { sendMessage } };
    return {
        rows, data, listeners, sendMessage,
        mutate: () => { for (const observer of [...observers]) observer.callback([]); },
        options: () => [...observers].map(observer => observer.options),
        cleanup: () => {
            observers.clear();
            delete globalThis.MutationObserver;
        }
    };
}

function verdictRow(id, { handle = 'Mayank', index = 'A1', code = 'TESTING', text = 'Running on test 1', waiting = true } = {}) {
    const state = { code, text, waiting };
    const node = {
        getAttribute: () => state.code,
        get textContent() { return state.text; },
        classList: { contains: value => value === (state.waiting ? 'verdict-waiting' : 'verdict-rejected') }
    };
    return {
        dataset: { submissionId: String(id) },
        state,
        querySelectorAll(selector) {
            if (selector === 'a[href*="/profile/"]') return [{ href: '/profile/' + handle }];
            if (selector === 'a[href*="/problem/"]') return [{ href: '/contest/1/problem/' + index }];
            return [node];
        }
    };
}
const flushTasks = () => new Promise(resolve => setImmediate(resolve));

test.each([
    ['Wrong answer on test 4', 'WRONG_ANSWER'],
    ['Time limit exceeded on pretest 2', 'TIME_LIMIT_EXCEEDED'],
    ['Memory limit exceeded', 'MEMORY_LIMIT_EXCEEDED'],
    ['Runtime error on test 1', 'RUNTIME_ERROR'],
    ['Compilation error', 'COMPILATION_ERROR'],
    ['Accepted', 'OK']
])('recognizes visible verdict "%s" even while the outer attribute remains TESTING', (text, expected) => {
    expect(readVerdict(verdictRow(20, { text, waiting: false }))).toBe(expected);
});
test('still ignores a non-final testing message', () => {
    expect(readVerdict(verdictRow(20))).toBeNull();
    expect(readVerdict(verdictRow(20, { text: 'Pretests passed', waiting: false }))).toBeNull();
});

test('a WA appears immediately from the live DOM even if the Codeforces API hangs', async () => {
    const row = verdictRow(42);
    const intent = { handle: 'mayank', id: 42, started: Date.now(), contest: '1', index: 'A1' };
    const page = livePage({ rows: [row], intent });
    try {
        startSubmissionTracker();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(showSystemWindow).not.toHaveBeenCalled();
        expect(page.options().some(options => options.characterData && options.childList && options.attributeFilter.includes('class'))).toBe(true);
        // The original attribute still says TESTING. Only the displayed
        // label and class change, exactly the sort of live update we missed.
        row.state.text = 'Wrong answer on test 2';
        row.state.waiting = false;
        page.mutate();
        await flushTasks();
        expect(showSystemWindow).toHaveBeenCalledTimes(1);
        expect(showSystemWindow).toHaveBeenCalledWith(expect.stringContaining('ATTACK MISSED'), 'No XP earned.', expect.objectContaining({ key: 'submission-42', submissionNotice: true }));
        expect(page.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'SYNC_SUBMISSION', handle: 'mayank', id: 42, questIntent: expect.objectContaining({ contest: '1', index: 'A1', started: expect.any(Number) }) }));
        expect(page.data.size).toBe(0);
    } finally { page.cleanup(); }
});

test('the status watcher handles successive live verdicts without replaying history or another hunter', async () => {
    const old = verdictRow(10, { code: 'WRONG_ANSWER', text: 'Wrong answer on test 1', waiting: false });
    const foreign = verdictRow(11, { handle: 'DifferentHunter' });
    const first = verdictRow(12);
    const page = livePage({ rows: [old, foreign, first] });
    try {
        startSubmissionTracker();
        expect(showSystemWindow).not.toHaveBeenCalled();
        first.state.text = 'Wrong answer on test 3';
        first.state.waiting = false;
        foreign.state.text = 'Wrong answer on test 2';
        foreign.state.waiting = false;
        page.mutate();
        await flushTasks();
        const second = verdictRow(13);
        page.rows.unshift(second);
        page.mutate();
        second.state.code = 'WRONG_ANSWER';
        second.state.text = 'Wrong answer on test 4';
        second.state.waiting = false;
        page.mutate();
        await flushTasks();
        page.mutate();
        await flushTasks();
        expect(showSystemWindow.mock.calls.map(call => call[2].key)).toEqual(['submission-12', 'submission-13']);
        expect(fetch).toHaveBeenCalledTimes(2);
    } finally { page.cleanup(); }
});

test('a submission form handled without navigation starts tracking the new row immediately', async () => {
    const historical = verdictRow(80, { code: 'WRONG_ANSWER', text: 'Wrong answer', waiting: false });
    const page = livePage({ rows: [historical], pathname: '/contest/1/problem/A1' });
    try {
        startSubmissionTracker();
        const form = {
            querySelector: () => ({}),
            elements: { namedItem: name => name === 'submittedProblemIndex' ? { value: 'A1' } : null }
        };
        page.listeners.get('submit')({ target: form });
        const newRow = verdictRow(81, { code: null, text: 'Wrong answer on test 1', waiting: false });
        page.rows.unshift(newRow);
        page.mutate();
        await flushTasks();
        expect(showSystemWindow.mock.calls.map(call => call[2].key)).toEqual(['submission-81']);
        expect(page.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'SYNC_SUBMISSION', handle: 'mayank', id: 81, questIntent: expect.objectContaining({ contest: '1', index: 'A1', started: expect.any(Number) }) }));
    } finally { page.cleanup(); }
});

test('a problem sidebar verdict wrapper can identify its own submission without an author link', async () => {
    const row = verdictRow(91);
    // Codeforces' personal submission table may carry the ID on the verdict
    // wrapper rather than on the tr, with no separate profile link.
    delete row.dataset.submissionId;
    const originalQuery = row.querySelectorAll.bind(row);
    const wrapper = originalQuery('verdict')[0];
    const originalAttribute = wrapper.getAttribute;
    wrapper.getAttribute = name => name === 'submissionid' ? '91' : originalAttribute(name);
    wrapper.closest = () => row;
    row.querySelector = selector => selector === '[submissionid]' ? wrapper : null;
    row.querySelectorAll = selector => selector === 'a[href*="/profile/"]' ? [] : originalQuery(selector);
    row.closest = selector => selector === '#sidebar' ? {} : {
        querySelector: () => ({ textContent: 'Last submissions' })
    };
    const page = livePage({ pathname: '/contest/1/problem/A1' });
    const originalDocumentQuery = document.querySelectorAll;
    document.querySelectorAll = selector => selector === '[submissionid]' ? [wrapper] : originalDocumentQuery(selector);
    try {
        startSubmissionTracker();
        expect(showSystemWindow).not.toHaveBeenCalled();
        row.state.text = 'Wrong answer on test 5';
        row.state.waiting = false;
        page.mutate();
        await flushTasks();
        expect(showSystemWindow.mock.calls.map(call => call[2].key)).toEqual(['submission-91']);
    } finally { page.cleanup(); }
});

test('opening a rated problem prepares XP locally before the server preflight returns', async () => {
    const page = livePage({ pathname: '/contest/1/problem/A1' });
    const originalQuery = document.querySelector;
    document.querySelector = selector => selector === 'span[title="Difficulty"]'
        ? { textContent: '*800' } : originalQuery(selector);
    let confirm;
    page.sendMessage.mockImplementation(req => {
        if (req.type === 'PREVIEW_REWARD') return new Promise(() => {});
        if (req.type === 'CLAIM_NOTIFICATION') return Promise.resolve(true);
        if (req.type === 'SYNC_SUBMISSION') return new Promise(resolve => { confirm = resolve; });
        return Promise.resolve({ ok: true, data: fresh });
    });
    try {
        startSubmissionTracker();
        await flushTasks();
        const identity = { handle: 'mayank', contest: '1', index: 'A1' };
        expect(getRewardPreview(identity)).toMatchObject({ problemRating: 800, hunterRating: 1200, xp: 50 });
        expect(page.sendMessage).toHaveBeenCalledWith({ type: 'PREVIEW_REWARD', ...identity });
        const form = { querySelector: () => ({}), elements: { namedItem: name =>
            name === 'submittedProblemIndex' ? { value: 'A1' } : null } };
        // A stalled profile read should not block a prepared numeric reward.
        getCachedProfile.mockImplementationOnce(() => new Promise(() => {}));
        page.listeners.get('submit')({ target: form });
        const newRow = verdictRow(201, { code: 'OK', text: 'Accepted', waiting: false });
        page.rows.push(newRow);
        page.mutate();
        await flushTasks();
        expect(showSystemWindow).toHaveBeenCalledWith(expect.stringContaining('MONSTER DEFEATED'), '+50 XP',
            expect.objectContaining({ key: 'submission-201', xp: 50, detail: 'Estimated' }));
        expect(page.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'SYNC_SUBMISSION', handle: 'mayank', id: 201, questIntent: expect.objectContaining({ contest: '1', index: 'A1', started: expect.any(Number) }) }));
        // Even if confirmation is still pending, the optimistic UI is open.
        expect(typeof confirm).toBe('function');
    } finally { page.cleanup(); }
});

test('a cached known solve displays zero XP immediately rather than a positive provisional reward', async () => {
    const intent = { handle: 'mayank', id: 202, started: Date.now(), contest: '1', index: 'A1' };
    const row = verdictRow(202, { code: 'OK', text: 'Accepted', waiting: false });
    const page = livePage({ rows: [row], intent });
    saveRewardPreview(intent, { problemRating: 800, hunterRating: 1200, alreadySolved: true });
    page.sendMessage.mockImplementation(async req => {
        if (req.type === 'CLAIM_NOTIFICATION') return true;
        if (req.type === 'SYNC_SUBMISSION') return { ok: true, data: { status: 'VERIFIED', verdict: 'OK', id: req.id, xp: 0 } };
        return { ok: true, data: fresh };
    });
    try {
        startSubmissionTracker();
        await flushTasks();
        expect(showSystemWindow.mock.calls[0][2]).toMatchObject({ xp: 0, detail: 'Previously defeated' });
        expect(showSystemWindow.mock.calls.every(call => call[2].xp === 0)).toBe(true);
    } finally { page.cleanup(); }
});

test('a duplicate receipt corrects the same estimate, or shows a correction if the estimate was acknowledged', async () => {
    const intent = { handle: 'mayank', id: 203, started: Date.now(), contest: '1', index: 'A1', rating: 800 };
    const row = verdictRow(203, { code: 'OK', text: 'Accepted', waiting: false });
    const page = livePage({ rows: [row], intent });
    saveRewardPreview(intent, { problemRating: 800, hunterRating: 1200, alreadySolved: false });
    page.sendMessage.mockImplementation(async req => {
        if (req.type === 'CLAIM_NOTIFICATION') return true;
        if (req.type === 'SYNC_SUBMISSION') return { ok: true, data: { status: 'VERIFIED', verdict: 'OK', id: req.id, xp: 0 } };
        return { ok: true, data: fresh };
    });
    showSystemWindow.mockImplementation((_title, _message, options) =>
        options.key === 'submission-203' && options.xp === 0 ? null : {});
    try {
        startSubmissionTracker();
        await flushTasks();
        expect(showSystemWindow.mock.calls[0][2]).toMatchObject({ key: 'submission-203', xp: 50 });
        expect(showSystemWindow).toHaveBeenCalledWith('XP CORRECTION', expect.stringContaining('estimated XP does not count'),
            expect.objectContaining({ key: 'submission-203-correction', xp: 0 }));
        expect(getRewardPreview(intent).alreadySolved).toBe(true);
    } finally { page.cleanup(); showSystemWindow.mockReset(); }
});

test('an AC with no known difficulty shows its verdict immediately without a fabricated XP estimate', async () => {
    const intent = { handle: 'mayank', id: 204, started: Date.now(), contest: '1', index: 'A1' };
    const page = livePage({ rows: [verdictRow(204, { code: 'OK', text: 'Accepted', waiting: false })], intent });
    page.sendMessage.mockImplementation(req => req.type === 'CLAIM_NOTIFICATION' ? Promise.resolve(true) : new Promise(() => {}));
    try {
        startSubmissionTracker();
        await flushTasks();
        expect(showSystemWindow).toHaveBeenCalledWith(expect.stringContaining('MONSTER DEFEATED'), '',
            expect.not.objectContaining({ xp: expect.any(Number) }));
    } finally { page.cleanup(); }
});

test('a late solve preflight cannot mistake the current AC for a previous solve', async () => {
    const page = livePage({ pathname: '/contest/1/problem/A1' });
    const originalQuery = document.querySelector;
    document.querySelector = selector => selector === 'span[title="Difficulty"]'
        ? { textContent: '*800' } : originalQuery(selector);
    let preflight;
    page.sendMessage.mockImplementation(req => {
        if (req.type === 'PREVIEW_REWARD') return new Promise(resolve => { preflight = resolve; });
        if (req.type === 'CLAIM_NOTIFICATION') return Promise.resolve(true);
        if (req.type === 'SYNC_SUBMISSION') return Promise.resolve({ ok: true, data: { status: 'VERIFIED', verdict: 'OK', id: req.id, xp: 50 } });
        return Promise.resolve({ ok: true, data: fresh });
    });
    try {
        startSubmissionTracker();
        await flushTasks();
        page.listeners.get('submit')({ target: {
            querySelector: () => ({}), elements: { namedItem: name =>
                name === 'submittedProblemIndex' ? { value: 'A1' } : null }
        } });
        preflight({ ok: true, data: { currentRating: 1200, alreadySolved: true } });
        await flushTasks();
        page.rows.push(verdictRow(205, { code: 'OK', text: 'Accepted', waiting: false }));
        page.mutate();
        await flushTasks();
        expect(showSystemWindow.mock.calls[0][2]).toMatchObject({ xp: 50, detail: 'Estimated' });
        expect(showSystemWindow.mock.calls.every(call => call[2].xp === 50)).toBe(true);
    } finally { page.cleanup(); }
});

test('a reloaded problem page does not mistake its saved submission for an earlier solve', async () => {
    const intent = { handle: 'mayank', contest: '1', index: 'A1', id: 206, started: Date.now(), rating: 800 };
    const page = livePage({ pathname: '/contest/1/problem/A1', intent,
        rows: [verdictRow(206, { code: 'OK', text: 'Accepted', waiting: false })] });
    page.sendMessage.mockImplementation(async req => {
        if (req.type === 'CLAIM_NOTIFICATION') return true;
        if (req.type === 'SYNC_SUBMISSION') return { ok: true, data: { status: 'VERIFIED', verdict: 'OK', id: req.id, xp: 50 } };
        return { ok: true, data: fresh };
    });
    try {
        startSubmissionTracker();
        await flushTasks();
        expect(page.sendMessage.mock.calls.some(([req]) => req.type === 'PREVIEW_REWARD')).toBe(false);
        expect(showSystemWindow.mock.calls[0][2]).toMatchObject({ xp: 50, detail: 'Estimated' });
    } finally { page.cleanup(); }
});

test('matching confirmation does not reopen an acknowledged reward', async () => {
    const intent = { handle: 'mayank', id: 207, started: Date.now(), contest: '1', index: 'A1', rating: 800 };
    const page = livePage({ rows: [verdictRow(207, { code: 'OK', text: 'Accepted', waiting: false })], intent });
    saveRewardPreview(intent, { problemRating: 800, hunterRating: 1200 });
    page.sendMessage.mockImplementation(async req => {
        if (req.type === 'CLAIM_NOTIFICATION') return true;
        if (req.type === 'SYNC_SUBMISSION') return { ok: true, data: { status: 'VERIFIED', verdict: 'OK', id: req.id, xp: 50 } };
        return { ok: true, data: fresh };
    });
    showSystemWindow.mockImplementationOnce(() => ({})).mockImplementationOnce(() => null);
    try {
        startSubmissionTracker();
        await flushTasks();
        expect(showSystemWindow.mock.calls).toHaveLength(2);
        expect(showSystemWindow.mock.calls.every(([title, , options]) => title.includes('MONSTER DEFEATED') && options.key === 'submission-207')).toBe(true);
    } finally { page.cleanup(); showSystemWindow.mockReset(); }
});

test('late submission metadata fills the immediate AC window while the engine is still pending', async () => {
    const intent = { handle: 'mayank', id: 208, started: Date.now(), contest: '1', index: 'A1' };
    const page = livePage({ rows: [verdictRow(208, { code: 'OK', text: 'Accepted', waiting: false })], intent });
    let metadata;
    globalThis.fetch = jest.fn(() => new Promise(resolve => { metadata = resolve; }));
    page.sendMessage.mockImplementation(req => req.type === 'CLAIM_NOTIFICATION' ? Promise.resolve(true) : new Promise(() => {}));
    try {
        startSubmissionTracker();
        await flushTasks();
        expect(showSystemWindow.mock.calls[0][1]).toBe('');
        metadata({ json: async () => ({ status: 'OK', result: [{ ...sample, id: 208, problem: { ...sample.problem, rating: 800 } }] }) });
        await flushTasks();
        expect(showSystemWindow.mock.calls[1][2]).toMatchObject({ key: 'submission-208', xp: 50, detail: 'Estimated' });
        expect(fetch).toHaveBeenCalledTimes(1);
    } finally { page.cleanup(); }
});

test('a final API verdict triggers an immediate shared XP notice even when the Codeforces row remains queued', async () => {
    const row = verdictRow(901, { code: 'IN_QUEUE', text: 'In queue' });
    const time = Date.now();
    const intent = { handle: 'mayank', id: 901, started: time, contest: '1', index: 'A1',
        rating: 1600, rewardHint: { hunterRating: 1200 } };
    const page = livePage({ rows: [row], intent });
    globalThis.chrome.storage = { local: {} };
    globalThis.chrome.runtime.onMessage = { addListener: jest.fn() };
    globalThis.window.addEventListener = jest.fn();
    const intervals = [];
    const original = globalThis.setInterval;
    const intervalSpy = jest.spyOn(globalThis, 'setInterval').mockImplementation((...args) => {
        const timer = original(...args);
        intervals.push(timer);
        return timer;
    });
    let verify;
    page.sendMessage.mockImplementation(req => {
        switch (req.type) {
            case 'TRACKER_LIST': return Promise.resolve({ intents: [], notices: [] });
            case 'TRACKER_RECENT': return Promise.resolve([{ ...sample, id: 901, creationTimeSeconds: Math.floor(time / 1000) }]);
            case 'TRACKER_PUBLISH': {
                const listener = chrome.runtime.onMessage.addListener.mock.calls[0][0];
                listener({ type: 'TRACKER_NOTICE', notice: { ...req.notice, handle: req.handle } });
                return Promise.resolve(true);
            }
            case 'SYNC_SUBMISSION': return new Promise(resolve => { verify = resolve; });
            case 'TRACKER_PROFILE': return Promise.resolve({ ok: true, data: fresh });
            default: return Promise.resolve(true);
        }
    });
    try {
        startSubmissionTracker();
        for (let i = 0; i < 4; i++) await flushTasks();
        expect(row.state.code).toBe('IN_QUEUE');
        expect(readVerdict(row)).toBeNull();
        expect(showSystemWindow).toHaveBeenCalledWith(expect.stringContaining('MONSTER DEFEATED'), '+200 XP',
            expect.objectContaining({ key: 'submission-901', xp: 200, submissionNotice: true, sharedNotice: true }));
        expect(verify).toBeDefined();
        verify({ ok: true, data: { status: 'VERIFIED', id: 901, xp: 180, verdict: 'OK' } });
        await flushTasks();
        expect(showSystemWindow).toHaveBeenLastCalledWith(expect.stringContaining('MONSTER DEFEATED'), '+180 XP',
            expect.objectContaining({ key: 'submission-901', xp: 180, submissionNotice: true, sharedNotice: true }));
        expect(page.sendMessage.mock.calls.filter(([req]) => req.type === 'TRACKER_RECENT')).toHaveLength(1);
        expect(fetch).not.toHaveBeenCalled();
    } finally {
        for (const timer of intervals) clearInterval(timer);
        intervalSpy.mockRestore();
        page.cleanup();
        delete globalThis.chrome.storage;
    }
});

test('a different Codeforces page resumes four shared pending submissions and publishes all final notices', async () => {
    const page = livePage({ pathname: '/blog/entry/123' });
    const time = Date.now();
    const intents = [21, 22, 23, 24].map((id, i) => ({
        handle: 'mayank', id, token: 'form-' + id, started: time, contest: '1',
        index: String.fromCharCode(65 + i), rating: 1600, rewardHint: { hunterRating: 1200 }
    }));
    const rows = intents.map((intent, i) => ({
        ...sample, id: intent.id, creationTimeSeconds: Math.floor(time / 1000),
        problem: { contestId: 1, index: intent.index, rating: 1600 },
        verdict: i === 1 ? 'WRONG_ANSWER' : 'OK'
    }));
    const published = [];
    globalThis.chrome.storage = { local: {} };
    globalThis.chrome.runtime.onMessage = { addListener: jest.fn() };
    globalThis.window.addEventListener = jest.fn();
    const intervals = [];
    const original = globalThis.setInterval;
    const intervalSpy = jest.spyOn(globalThis, 'setInterval').mockImplementation((...args) => {
        const timer = original(...args);
        intervals.push(timer);
        return timer;
    });
    page.sendMessage.mockImplementation(async req => {
        if (req.type === 'TRACKER_LIST') return { intents, notices: [] };
        if (req.type === 'TRACKER_RECENT') return rows;
        if (req.type === 'TRACKER_PUBLISH') {
            published.push(req.notice);
            chrome.runtime.onMessage.addListener.mock.calls[0][0]({
                type: 'TRACKER_NOTICE', notice: { ...req.notice, handle: req.handle }
            });
            return true;
        }
        if (req.type === 'TRACKER_PROFILE') return { ok: true, data: fresh };
        if (req.type === 'SYNC_SUBMISSION') {
            const verdict = rows.find(row => row.id === req.id).verdict;
            return { ok: true, data: { id: req.id, status: 'VERIFIED', xp: verdict === 'OK' ? 200 : 0, verdict } };
        }
        return true;
    });
    try {
        startSubmissionTracker();
        for (let i = 0; i < 6; i++) await flushTasks();
        expect(new Set(published.map(n => n.key))).toEqual(new Set(['submission-21', 'submission-22', 'submission-23', 'submission-24']));
        expect(published.filter(n => n.phase === 'verdict' && n.options.xp === 200)).toHaveLength(3);
        expect(new Set(showSystemWindow.mock.calls.map(([, , options]) => options.key)))
            .toEqual(new Set(['submission-21', 'submission-22', 'submission-23', 'submission-24']));
        expect(showSystemWindow.mock.calls.every(([, , options]) => options.submissionNotice && options.sharedNotice)).toBe(true);
        expect(page.sendMessage.mock.calls.filter(([req]) => req.type === 'TRACKER_FINISH')).toHaveLength(4);
        expect(fetch).not.toHaveBeenCalled();
    } finally {
        for (const timer of intervals) clearInterval(timer);
        intervalSpy.mockRestore();
        page.cleanup();
        delete globalThis.chrome.storage;
    }
});

test('recovery sends the latest shared receipt with its stable key and retries an acknowledgement that was interrupted by refresh', async () => {
    const page = livePage({ pathname: '/blog/entry/124' });
    globalThis.chrome.storage = { local: {} };
    globalThis.chrome.runtime.onMessage = { addListener: jest.fn() };
    globalThis.window.addEventListener = jest.fn();
    const intervalSpy = jest.spyOn(globalThis, 'setInterval').mockImplementation(() => 1);
    const notice = {
        key: 'submission-reload-ack-test', handle: 'mayank', title: 'MONSTER DEFEATED',
        message: 'Confirmed', options: { xp: 75, submissionNotice: true }
    };
    let acks = 0;
    showSystemWindow.mockReturnValue(null); // local tombstone from the previous document
    page.sendMessage.mockImplementation(async req => {
        if (req.type === 'TRACKER_LIST') return { intents: [], notices: [notice] };
        if (req.type === 'TRACKER_ACK') return ++acks === 1 ? null : true;
        return true;
    });
    try {
        startSubmissionTracker();
        await flushTasks();
        expect(showSystemWindow).toHaveBeenCalledWith('MONSTER DEFEATED', 'Confirmed',
            expect.objectContaining({ key: notice.key, xp: 75, sharedNotice: true, onAcknowledge: expect.any(Function) }));
        expect(acks).toBe(1);
        await page.listeners.get('visibilitychange')();
        await flushTasks();
        expect(acks).toBe(2);
        await page.listeners.get('visibilitychange')();
        expect(acks).toBe(2);
        expect(page.sendMessage.mock.calls.every(([req]) => ['TRACKER_LIST', 'TRACKER_ACK'].includes(req.type))).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
    } finally {
        intervalSpy.mockRestore();
        page.cleanup();
        showSystemWindow.mockReset();
        delete globalThis.chrome.storage;
    }
});
