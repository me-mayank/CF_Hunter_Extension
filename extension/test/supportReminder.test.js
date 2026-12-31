import { jest } from '@jest/globals';
import { createSupportReminder, REMINDER_KEY } from '../src/background/supportReminder.js';
import { CF_VERDICT_MAPPING } from '../src/shared/constants.js';
import { isReminderPage, REMINDER_MIN_SOLVES, REMINDER_PERIOD_MS, REMINDER_SNOOZE_MS } from '../src/shared/reminderPolicy.js';

const DAY = 86400000;
function fixture() {
    let time = 1700000000000;
    const values = {};
    let tail = Promise.resolve();
    const storage = {
        get: jest.fn(async key => ({ [key]: structuredClone(values[key]) })),
        set: jest.fn(async patch => { Object.assign(values, structuredClone(patch)); })
    };
    const withLock = (_name, fn) => {
        const run = tail.then(fn, fn);
        tail = run.catch(() => {});
        return run;
    };
    const reminder = createSupportReminder(storage, withLock, () => time);
    return {
        reminder, storage, state: () => values[REMINDER_KEY], now: () => time,
        advance: days => { time += days * DAY; },
        restart: () => createSupportReminder(storage, withLock, () => time)
    };
}
function receipt(id, options = {}) {
    return { key: 'submission-' + id, phase: 'verified', title: CF_VERDICT_MAPPING.OK.text, options: { xp: 50 }, ...options };
}
async function engage(reminder) {
    for (let i = 1; i <= REMINDER_MIN_SOLVES; i++) await reminder.noteVerifiedSolve('production', receipt(i));
}

test('first eligibility requires 14 days and 20 distinct verified first solves', async () => {
    const f = fixture();
    await f.reminder.initialize();
    expect(f.state().nextAt).toBe(f.now() + REMINDER_PERIOD_MS);
    await engage(f.reminder);
    f.advance(13);
    expect(await f.reminder.claim()).toBe(false);
    f.advance(1);
    expect(await f.reminder.claim()).toBe(true);
    expect(f.state().nextAt).toBe(f.now() + REMINDER_PERIOD_MS);
    expect(await f.reminder.claim()).toBe(false);
});

test('no reminder merely because the user installed the extension a long time ago', async () => {
    const f = fixture();
    await f.reminder.initialize();
    f.advance(90);
    for (let i = 1; i < REMINDER_MIN_SOLVES; i++) await f.reminder.noteVerifiedSolve('production', receipt(i));
    expect(await f.reminder.claim()).toBe(false);
    await f.reminder.noteVerifiedSolve('production', receipt(REMINDER_MIN_SOLVES));
    expect(await f.reminder.claim()).toBe(true);
});

test('monotonic 30-day snooze survives worker restart and is not shortened by updates', async () => {
    const f = fixture();
    await f.reminder.initialize();
    await engage(f.reminder);
    f.advance(14);
    expect(await f.reminder.claim()).toBe(true);
    await f.reminder.snooze();
    expect(f.state().nextAt).toBe(f.now() + REMINDER_SNOOZE_MS);
    const restarted = f.restart();
    f.advance(14);
    await restarted.initialize(); // Extension update/restart must not reset schedule
    expect(await restarted.claim()).toBe(false);
    f.advance(15);
    expect(await restarted.claim()).toBe(false);
    f.advance(1);
    expect(await restarted.claim()).toBe(true);
    expect(f.state().nextAt).toBe(f.now() + REMINDER_PERIOD_MS);
});

test('simultaneous tabs can claim the due reminder only once', async () => {
    const f = fixture();
    await engage(f.reminder);
    f.advance(14);
    const results = await Promise.all([f.reminder.claim(), f.restart().claim(), f.restart().claim()]);
    expect(results.filter(Boolean)).toHaveLength(1);
});

test('duplicates, estimates, zero XP, verdict corrections, difficulty bonuses and development receipts do not increase engagement', async () => {
    const f = fixture();
    await f.reminder.initialize();
    await f.reminder.noteVerifiedSolve('production', receipt(42));
    await f.reminder.noteVerifiedSolve('production', receipt(42));
    for (const notice of [
        receipt(43, { phase: 'verdict' }), receipt(44, { options: { xp: 0 } }),
        receipt(45, { key: 'submission-45-correction' }), receipt(46, { key: 'difficulty-46' }),
        receipt(47, { title: CF_VERDICT_MAPPING.WRONG_ANSWER.text }),
        receipt(48, { options: { xp: '50' } })
    ]) expect(await f.reminder.noteVerifiedSolve('production', notice)).toBe(false);
    await f.reminder.noteVerifiedSolve('staging', receipt(49));
    expect(f.state().solves).toEqual(['submission-42']);
    await engage(f.reminder);
    expect(f.state()).toMatchObject({ engaged: true, solves: [] });
    const writeCount = f.storage.set.mock.calls.length;
    await f.reminder.noteVerifiedSolve('production', receipt(100));
    expect(f.storage.set).toHaveBeenCalledTimes(writeCount);
});

test.each(['/','/profile/me_mayank20','/profile/me_mayank20/'])('quiet page %s can show a due reminder', path => {
    expect(isReminderPage('https://codeforces.com' + path)).toBe(true);
});
test.each(['/contest/1234','/gym/123','/contest/1234/my','/contest/1234/standings','/problemset','/submissions/me','/blog/entry/1'])('non-practice page %s never shows an automatic reminder, even with a rating', path => {
    expect(isReminderPage('https://codeforces.com' + path, 1500)).toBe(false);
});
test.each(['/problemset/problem/1/A','/contest/1234/problem/A1','/gym/123/problem/B'])('problem page %s is eligible only with a published positive integer rating', path => {
    const url = 'https://codeforces.com' + path;
    expect(isReminderPage(url, 1500)).toBe(true);
    for (const rating of [undefined, null, 0, -1, NaN, '1500', 1500.5]) expect(isReminderPage(url, rating)).toBe(false);
});
test('third-party and malformed URLs are not eligible', () => {
    expect(isReminderPage('https://example.com/profile/foo')).toBe(false);
    expect(isReminderPage('not a url')).toBe(false);
});
