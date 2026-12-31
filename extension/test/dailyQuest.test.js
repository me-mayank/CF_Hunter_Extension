import { jest } from '@jest/globals';
import { createDailyQuestStore } from '../src/background/dailyQuest.js';
import { dailyQuestKey, localQuestDate } from '../src/storage/dailyQuest.js';

const problem = (contestId, index = 'A', rating = 1100) => ({ contestId, index, rating, name: 'Problem ' + contestId + index });
const date = new Date(2027, 0, 1, 13).getTime();
const day = 86400000;

function fixture() {
    const data = {};
    const storage = {
        get: jest.fn(async key => structuredClone({ [key]: data[key] })),
        set: jest.fn(async fields => Object.assign(data, structuredClone(fields)))
    };
    const tails = new Map();
    const withLock = (name, fn) => {
        const pending = (tails.get(name) || Promise.resolve()).then(fn);
        tails.set(name, pending.catch(() => {}));
        return pending;
    };
    let time = date;
    const now = () => time;
    const requestQuest = jest.fn(async (_mode, _handle, date) => ({ ok: true, data: {
        date, rating: 1100, problems: [problem(11), problem(12, 'A1'), problem(13, 'B', 1300)]
    } }));
    const make = () => createDailyQuestStore({ storage, withLock, requestQuest, now });
    return { data, storage, make, requestQuest, store: make(), advance: ms => { time += ms; }, now };
}

test('multiple tabs, refresh, and service worker restart reuse one same-day request; next local day replaces old data', async () => {
    const { store, make, requestQuest, advance, data } = fixture();
    const results = await Promise.all(Array.from({ length: 8 }, () => store.get('production', 'Hunter')));
    expect(results.every(record => record.quest.problems.length === 3)).toBe(true);
    expect(requestQuest).toHaveBeenCalledTimes(1);
    expect(await make().get('production', 'hunter')).toEqual(results[0]);
    expect(requestQuest).toHaveBeenCalledTimes(1);
    advance(day);
    const next = await make().get('production', 'hunter');
    expect(next.date).not.toBe(results[0].date);
    expect(requestQuest).toHaveBeenCalledTimes(2);
    expect(Object.keys(data)).toEqual([dailyQuestKey('production', 'hunter')]);
});

test('mode and signed-in hunter are isolated', async () => {
    const { store, requestQuest, data } = fixture();
    await store.get('local', 'hunter');
    await store.get('production', 'hunter');
    await store.get('production', 'another');
    expect(requestQuest).toHaveBeenCalledTimes(3);
    expect(Object.keys(data)).toHaveLength(3);
});

test('only verified AC for matching daily target and same-day submission counts; replay is idempotent', async () => {
    const { store, make, requestQuest, now, advance } = fixture();
    await store.get('local', 'hunter');
    const intent = { id: 1, contest: '12', index: 'A1', started: now() };
    const receipt = { status: 'VERIFIED', id: 1, verdict: 'OK', xp: 100 };
    expect(await store.noteVerified('local', 'hunter', intent, { ...receipt, verdict: 'WRONG_ANSWER' })).toBe(false);
    expect(await store.noteVerified('local', 'hunter', intent, { ...receipt, status: 'PROCESSING' })).toBe(false);
    expect(await store.noteVerified('local', 'hunter', intent, { ...receipt, id: 999 })).toBe(false);
    expect(await store.noteVerified('local', 'hunter', { ...intent, index: 'A' }, receipt)).toBe(false);
    expect(await store.noteVerified('local', 'hunter', { ...intent, started: now() - day }, receipt)).toBe(false);
    expect(await store.noteVerified('production', 'hunter', intent, receipt)).toBe(false);
    expect(await store.noteVerified('local', 'hunter', intent, receipt)).toBe(true);
    expect(await make().noteVerified('local', 'hunter', intent, receipt)).toBe(false);
    const record = await make().get('local', 'hunter');
    expect(record.quest.problems[1]).toMatchObject({ completedAt: now(), submissionId: 1 });
    expect(record.quest.problems[0].completedAt).toBeUndefined();
    expect(requestQuest).toHaveBeenCalledTimes(1);
    advance(day);
    const next = await make().get('local', 'hunter');
    expect(next.quest.problems.every(p => !p.completedAt)).toBe(true);
    expect(await store.noteVerified('local', 'hunter', intent, receipt)).toBe(false);
});

test('completion uses an existing zero-XP verified AC without awarding any extra XP or network request', async () => {
    const { store, requestQuest, now } = fixture();
    await store.get('production', 'hunter');
    expect(await store.noteVerified('production', 'hunter', { id: 44, contest: 11, index: 'A', started: now() },
        { status: 'VERIFIED', id: 44, verdict: 'OK', xp: 0 })).toBe(true);
    const record = await store.get('production', 'hunter');
    expect(record.quest.problems[0]).toMatchObject({ submissionId: 44 });
    expect(record.quest.problems[0].xp).toBeUndefined();
    expect(requestQuest).toHaveBeenCalledTimes(1);
});

test('outage and registration delays persist cooldown across tab visits and worker restart', async () => {
    const { store, make, requestQuest, advance } = fixture();
    requestQuest.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce({ ok: false, reason: 'NOT_FOUND' });
    expect((await store.get('local', 'hunter')).reason).toBe('UNAVAILABLE');
    await Promise.all(Array.from({ length: 20 }, () => make().get('local', 'hunter')));
    expect(requestQuest).toHaveBeenCalledTimes(1);
    advance(300000);
    expect((await make().get('local', 'hunter')).reason).toBe('HUNTER_NOT_READY');
    advance(300000);
    expect((await store.get('local', 'hunter')).quest.problems).toHaveLength(3);
    expect(requestQuest).toHaveBeenCalledTimes(3);
});

test('a response crossing midnight is ignored and a new day can generate normally', async () => {
    const { store, requestQuest, advance } = fixture();
    requestQuest.mockImplementationOnce(async (_mode, _handle, date) => {
        advance(day);
        return { ok: true, data: { date, problems: [problem(1)] } };
    });
    expect(await store.get('local', 'hunter')).toBeNull();
    expect((await store.get('local', 'hunter')).quest.problems).toHaveLength(3);
    expect(requestQuest).toHaveBeenCalledTimes(2);
});

test('invalid payload and duplicate problem IDs are refused; empty eligible list is saved without regenerating', async () => {
    const { store, requestQuest, advance, now } = fixture();
    requestQuest.mockResolvedValueOnce({ ok: true, data: { date: localQuestDate(now()), problems: [problem(1), problem(1)] } });
    expect((await store.get('local', 'hunter')).reason).toBe('UNAVAILABLE');
    advance(120000);
    requestQuest.mockResolvedValueOnce({ ok: true, data: { date: localQuestDate(now()), problems: [] } });
    expect((await store.get('local', 'hunter')).quest.problems).toEqual([]);
    expect((await store.get('local', 'hunter')).quest.problems).toEqual([]);
    expect(requestQuest).toHaveBeenCalledTimes(2);
});

test('rejects new targets above 2500 while retaining already assigned legacy quests until their local day expires', async () => {
    const { store, data, requestQuest, advance, now } = fixture();
    const key = dailyQuestKey('local', 'hunter');
    const today = localQuestDate(now());
    requestQuest.mockResolvedValueOnce({ ok: true, data: { date: today, problems: [problem(1, 'A', 2600)] } });
    expect((await store.get('local', 'hunter')).reason).toBe('UNAVAILABLE');
    data[key] = { date: today, quest: { date: today, problems: [problem(2, 'A', 2600)] } };
    expect((await store.get('local', 'hunter')).quest.problems[0].rating).toBe(2600);
    advance(day);
    expect((await store.get('local', 'hunter')).quest.problems.every(p => p.rating <= 2500)).toBe(true);
    expect(requestQuest).toHaveBeenCalledTimes(2);
});

test('honors the shared engine catalogue backoff across reloads', async () => {
    const { store, requestQuest, advance, now, make } = fixture();
    requestQuest.mockResolvedValueOnce({ ok: false, status: 503, retryAfter: 1800 });
    expect((await store.get('local', 'hunter')).retryAt).toBe(now() + 1800000);
    advance(300000);
    expect((await make().get('local', 'hunter')).reason).toBe('UNAVAILABLE');
    expect(requestQuest).toHaveBeenCalledTimes(1);
    advance(1500000);
    expect((await make().get('local', 'hunter')).quest.problems).toHaveLength(3);
});
