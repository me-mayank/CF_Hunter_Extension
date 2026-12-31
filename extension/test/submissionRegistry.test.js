import { jest } from '@jest/globals';
import { createSubmissionRegistry, createSharedStatusLookup, createSyncBatcher } from '../src/background/submissionRegistry.js';

function fixture() {
    const data = {};
    const storage = {
        get: async key => structuredClone({ [key]: data[key] }),
        set: async fields => Object.assign(data, structuredClone(fields))
    };
    let tail = Promise.resolve();
    const withLock = (_key, fn) => {
        const next = tail.then(fn);
        tail = next.catch(() => {});
        return next;
    };
    return { storage, withLock, registry: createSubmissionRegistry({ storage, withLock }) };
}
const mode = 'local';
const handle = 'mayank';
const intent = (id, token = 'form-' + id) => ({ id, token, handle, started: Date.now(), contest: '123', index: 'A' });
const notice = (id, xp, phase = 'verdict') => ({ key: 'submission-' + id, title: 'MONSTER DEFEATED', message: '+' + xp + ' XP', phase, options: { xp } });

test('four pending submissions, navigation and service-worker recreation preserve all intents', async () => {
    const { registry, storage, withLock } = fixture();
    await Promise.all([1, 2, 3, 4].map(id => registry.save(mode, handle, intent(id))));
    const restarted = createSubmissionRegistry({ storage, withLock });
    expect((await restarted.list(mode, handle)).intents.map(row => row.id)).toEqual([1, 2, 3, 4]);
    for (const id of [3, 1, 4, 2]) {
        await restarted.publish(mode, handle, notice(id, id * 10));
        await restarted.finish(mode, handle, intent(id));
    }
    const state = await registry.list(mode, handle);
    expect(state.intents).toEqual([]);
    expect(state.notices.map(row => row.key)).toEqual(['submission-3', 'submission-1', 'submission-4', 'submission-2']);
    expect(await restarted.save(mode, handle, intent(3))).toBe(false);
    await restarted.acknowledge(mode, handle, 'submission-3');
    expect((await registry.list(mode, handle)).notices).toHaveLength(3);
    expect((await registry.list('production', handle)).notices).toEqual([]);
});

test('a stale unbound save cannot resurrect the form or bind two forms to the same submission', async () => {
    const { registry } = fixture();
    const a = { ...intent(1, 'a'), id: undefined };
    const b = { ...intent(2, 'b'), id: undefined };
    await registry.save(mode, handle, a);
    await registry.save(mode, handle, b);
    expect(await registry.save(mode, handle, { ...a, id: 10 }, true)).toBe(true);
    expect(await registry.save(mode, handle, { ...b, id: 10 }, true)).toBe(false);
    expect(await registry.save(mode, handle, { ...b, id: 11 }, true)).toBe(true);
    await registry.save(mode, handle, a);
    expect((await registry.list(mode, handle)).intents.map(row => row.id)).toEqual([10, 11]);
    await registry.finish(mode, handle, { ...a, id: 10 });
    expect(await registry.save(mode, handle, a)).toBe(false);
});

test('acknowledged estimates reopen only if corrected; verified results cannot regress', async () => {
    const { registry } = fixture();
    await registry.publish(mode, handle, notice(1, 10));
    await registry.acknowledge(mode, handle, 'submission-1');
    expect(await registry.publish(mode, handle, notice(1, 10, 'verified'))).toBeNull();
    const correction = await registry.publish(mode, handle, notice(1, 25, 'verified'));
    expect(correction).toMatchObject({ key: 'submission-1-correction', title: 'XP CORRECTION', options: { xp: 25 } });
    await registry.publish(mode, handle, notice(2, 100, 'verified'));
    expect(await registry.publish(mode, handle, notice(2, 10))).toBeNull();
});

test('four simultaneous verdict lookups share a single Codeforces response', async () => {
    const fetchRows = jest.fn(async () => [4, 3, 2, 1].map(id => ({ id, verdict: 'OK' })));
    const lookup = createSharedStatusLookup(fetchRows);
    const rows = await Promise.all([1, 2, 3, 4].map(id => lookup(handle, id)));
    expect(rows.every(result => result.length === 4)).toBe(true);
    expect(fetchRows).toHaveBeenCalledTimes(1);
    await lookup(handle, 3);
    expect(fetchRows).toHaveBeenCalledTimes(1);
});

test('simultaneous syncs use one batched engine request and map receipts by ID', async () => {
    const sync = jest.fn(async (_handle, ids) => ({ ok: true, data: ids.map(id => ({ id, status: id === 2 ? 'PROCESSING' : 'VERIFIED' })) }));
    const batch = createSyncBatcher(sync, jest.fn(), 0);
    const results = await Promise.all([1, 2, 3, 4].map(id => batch(mode, handle, id)));
    expect(sync).toHaveBeenCalledTimes(1);
    expect(results[1]).toEqual({ ok: false, reason: 'PROCESSING' });
    expect(results[3].data.id).toBe(4);
});
