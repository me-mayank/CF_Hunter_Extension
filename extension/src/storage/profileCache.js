import { PROFILE_CACHE_TTL_MS, getBackendMode } from '../shared/constants.js';

async function cacheKey(handle) {
    const mode = await getBackendMode();
    const prefix = mode === 'production' ? 'hunter_' : mode + '_hunter_';
    return prefix + handle.toLowerCase();
}

export async function getCachedProfile(handle) {
    const key = await cacheKey(handle);
    const legacyKey = 'hunter_' + handle;
    const keys = key.startsWith('hunter_') ? [key, legacyKey] : [key];
    const values = await chrome.storage.local.get(keys);
    const cached = values[key] || values[legacyKey];
    if (!cached) return null;
    if (Date.now() - cached.timestamp > PROFILE_CACHE_TTL_MS) return { ...cached.data, _isOutdated: true };
    return cached.data;
}

export async function setCachedProfile(handle, data) {
    const key = await cacheKey(handle);
    await chrome.storage.local.set({ [key]: { data, timestamp: Date.now() } });
}
