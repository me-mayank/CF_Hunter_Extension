import { jest } from '@jest/globals';

const showSystemWindow = jest.fn();
const cached = { currentRating: 1200, hunterLevel: 8 };
const fresh = { currentRating: 1200, hunterLevel: 9 };
const setCachedProfile = jest.fn();
jest.unstable_mockModule('../src/content/hud/systemWindows.js', () => ({ showSystemWindow, checkMilestones: jest.fn() }));
jest.unstable_mockModule('../src/storage/profileCache.js', () => ({ getCachedProfile: async () => cached, setCachedProfile }));
jest.unstable_mockModule('../src/content/scrapers/profileScraper.js', () => ({ scrapeLoggedInHandle: () => 'Mayank' }));
const { startSubmissionTracker, matchSubmission, readVerdict } = await import('../src/content/submissionTracker.js');
const { rewardXP } = await import('../src/runtime/rewardXP.js');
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
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SYNC_SUBMISSION', handle: 'mayank', id: 12 });
    expect(showSystemWindow.mock.calls.at(-1)[1]).toBe(message);
    if (verdict === 'OK') {
        expect(showSystemWindow.mock.calls[0][1]).toContain('Estimated +200 XP');
        expect(showSystemWindow.mock.calls[0][2]).toMatchObject({ key: 'submission-12', xp: 200, submissionReward: true });
        expect(showSystemWindow.mock.calls.at(-1)[2]).toMatchObject({ key: 'submission-12', xp, submissionReward: true });
    }
    expect(setCachedProfile).toHaveBeenCalledWith('Mayank', fresh);
    expect(data.size).toBe(0);
});
