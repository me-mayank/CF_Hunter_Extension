// Shared durable state, scoped to backend mode and signed-in hunter. All
// read-modify-write operations are serialized by the browser lock manager.
export const TRACK_TTL = 30 * 86400000;
const keyOf = (mode, handle) => 'hunter-tracker/' + mode + '/' + handle.toLowerCase();
const idOf = intent => intent.id ? 'id:' + intent.id : 'intent:' + intent.token;
const noticePhase = phase => phase === 'verified' ? 2 : 1;

export function createSubmissionRegistry({ storage, withLock, now = Date.now }) {
    const transact = (mode, handle, fn) => withLock(keyOf(mode, handle), async () => {
        const key = keyOf(mode, handle);
        const raw = (await storage.get(key))[key] || {};
        const before = JSON.stringify(raw);
        const state = { intents: raw.intents || {}, notices: raw.notices || {}, finished: raw.finished || {} };
        for (const [k, v] of Object.entries(state.intents)) if (v.started < now() - TRACK_TTL) delete state.intents[k];
        for (const [k, v] of Object.entries(state.finished)) if (v < now() - TRACK_TTL) delete state.finished[k];
        // Acknowledged notices are tombstones until the delayed backend
        // receipt's retention expires. Unacknowledged notices never age out.
        for (const [k, v] of Object.entries(state.notices)) if (v.ackAt && v.ackAt < now() - TRACK_TTL) delete state.notices[k];
        const result = fn(state);
        if (before !== JSON.stringify(state)) await storage.set({ [key]: state });
        return result;
    });
    return {
        list(mode, handle) {
            return transact(mode, handle, state => ({
                intents: Object.values(state.intents),
                notices: Object.values(state.notices).filter(n => !n.ackAt)
            }));
        },
        save(mode, handle, intent, bind = false) {
            return transact(mode, handle, state => {
                const key = idOf(intent);
                const originalKey = 'intent:' + intent.token;
                const linked = intent.token && Object.entries(state.intents)
                    .find(([k, v]) => k.startsWith('id:') && v.token === intent.token);
                const actualKey = linked && !intent.id ? linked[0] : key;
                const existing = state.intents[actualKey];
                if (state.finished[actualKey] || state.finished[originalKey]) return false;
                if (bind && (linked && linked[0] !== key ||
                    existing?.token && intent.token && existing.token !== intent.token && !existing.token.startsWith('row:'))) return false;
                const previous = state.intents[originalKey] || existing;
                const merged = { ...previous, ...intent };
                if (existing?.id && !intent.id) merged.id = existing.id;
                if (existing?.token && !existing.token.startsWith('row:') && intent.token?.startsWith('row:')) merged.token = existing.token;
                if (existing?.verdict && !intent.verdict) merged.verdict = existing.verdict;
                if (previous?.verdict && !intent.verdict) merged.verdict = previous.verdict;
                if (merged.id) delete state.intents[originalKey];
                state.intents[actualKey] = merged;
                return true;
            });
        },
        finish(mode, handle, intent) {
            return transact(mode, handle, state => {
                const previous = state.intents[idOf(intent)];
                for (const key of new Set([idOf(intent), 'intent:' + intent.token, ...(previous?.token ? ['intent:' + previous.token] : [])])) {
                    delete state.intents[key];
                    state.finished[key] = now();
                }
                return true;
            });
        },
        publish(mode, handle, notice) {
            return transact(mode, handle, state => {
                const previous = state.notices[notice.key];
                if (previous && noticePhase(previous.phase) > noticePhase(notice.phase)) return null;
                if (previous?.ackAt) {
                    const changed = notice.phase === 'verified' &&
                        (previous.options?.xp !== notice.options?.xp || previous.title !== notice.title);
                    if (!changed) return null;
                    const key = notice.key + '-correction';
                    if (state.notices[key]) return null;
                    notice = { ...notice, key, title: 'XP CORRECTION', options: { ...notice.options, key, detail: notice.options?.detail || notice.message } };
                }
                if (state.notices[notice.key]?.ackAt) return null;
                const stored = { ...notice, handle, options: { ...notice.options, key: notice.key } };
                if (JSON.stringify(state.notices[notice.key]) === JSON.stringify(stored)) return null;
                state.notices[notice.key] = stored;
                return stored;
            });
        },
        acknowledge(mode, handle, key) {
            return transact(mode, handle, state => {
                if (state.notices[key]) state.notices[key].ackAt = now();
                return true;
            });
        }
    };
}

// A single in-flight public status request per hunter. The small result cache
// also coalesces independent tabs and four simultaneous queued problems.
export function createSharedStatusLookup(fetchRows, now = Date.now) {
    const entries = new Map();
    return (handle, oldestId = null) => {
        const key = handle.toLowerCase();
        const existing = entries.get(key);
        if (existing?.promise) return existing.promise;
        if (existing?.rows && now() - existing.at < 3500 &&
            (!oldestId || existing.rows.some(row => row.id === oldestId) || existing.oldestId && existing.oldestId <= oldestId)) {
            return Promise.resolve(existing.rows);
        }
        const entry = { oldestId };
        const promise = Promise.resolve().then(() => fetchRows(key, oldestId)).then(rows => {
            entry.rows = rows;
            entry.at = now();
            delete entry.promise;
            return rows;
        }, err => { entries.delete(key); throw err; });
        entry.promise = promise;
        entries.set(key, entry);
        // Bound the transient cache across account changes.
        if (entries.size > 32) entries.delete(entries.keys().next().value);
        return promise;
    };
}

export function createSyncBatcher(syncBatch, syncSingle, delay = 100) {
    const pending = new Map();
    return (mode, handle, id) => new Promise(resolve => {
        const key = mode + '/' + handle.toLowerCase();
        if (!pending.has(key)) {
            const jobs = [];
            pending.set(key, jobs);
            setTimeout(async () => {
                pending.delete(key);
                const ids = [...new Set(jobs.map(job => job.id))];
                const results = new Map();
                try {
                    for (let i = 0; i < ids.length; i += 64) {
                        const group = ids.slice(i, i + 64);
                        const response = await syncBatch(handle, group, mode);
                        if (response?.ok && Array.isArray(response.data)) {
                            for (const result of response.data) results.set(result.id, result.status === 'PROCESSING'
                                ? { ok: false, reason: 'PROCESSING' } : { ok: true, data: result });
                        } else if (response?.status === 400) {
                            // Old engines interpret /batch as an invalid submission ID.
                            for (const value of group) results.set(value, await syncSingle(handle, value, mode));
                        } else {
                            for (const value of group) results.set(value, response);
                        }
                    }
                } catch { /* callers retry */ }
                for (const job of jobs) job.resolve(results.get(job.id) || { ok: false, reason: 'UNREACHABLE' });
            }, delay);
        }
        pending.get(key).push({ id, resolve });
    });
}
