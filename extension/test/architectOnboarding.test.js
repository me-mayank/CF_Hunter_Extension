import { createArchitectOnboarding } from '../src/background/architectOnboarding.js';

function fixture() {
    const data = {};
    const storage = {
        get: async key => ({ [key]: data[key] }),
        set: async fields => Object.assign(data, fields)
    };
    let tail = Promise.resolve();
    const withLock = (_key, fn) => {
        const next = tail.then(fn);
        tail = next.catch(() => {});
        return next;
    };
    return { storage, withLock, onboarding: createArchitectOnboarding(storage, withLock) };
}

test('new installation shows the Architect note once across concurrent tabs and worker restarts', async () => {
    const { storage, withLock, onboarding } = fixture();
    await onboarding.install('install');
    const claims = await Promise.all([onboarding.claim(), onboarding.claim(), onboarding.claim()]);
    expect(claims).toEqual([true, false, false]);
    const restarted = createArchitectOnboarding(storage, withLock);
    expect(await restarted.claim()).toBe(false);
    await restarted.install('update');
    expect(await restarted.claim()).toBe(false);
});

test('upgrading an existing installation does not auto-open the note', async () => {
    const { onboarding } = fixture();
    await onboarding.install('update');
    expect(await onboarding.claim()).toBe(false);
});
