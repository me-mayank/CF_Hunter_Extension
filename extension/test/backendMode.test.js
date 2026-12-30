import { BACKEND_URLS, backendURL, getBackendMode } from '../src/shared/constants.js';
import { getCachedProfile, setCachedProfile } from '../src/storage/profileCache.js';

test('development, local, and production use separate caches and correct URLs', async () => {
    const values = {};
    globalThis.chrome = { storage: { local: {
        get: async keys => Object.fromEntries(keys.map(key => [key, values[key]])),
        set: async data => Object.assign(values, data)
    } } };
    expect(await getBackendMode()).toBe('production');
    values.localBackend = true;
    expect(await getBackendMode()).toBe('local');
    values.localBackend = false;
    for (const mode of ['staging', 'local', 'production']) {
        values.backendMode = mode;
        expect(await backendURL()).toBe(BACKEND_URLS[mode]);
        await setCachedProfile('Hunter', { handle: 'hunter', mode });
    }
    for (const mode of ['staging', 'local', 'production']) {
        values.backendMode = mode;
        expect((await getCachedProfile('Hunter')).mode).toBe(mode);
    }
});
