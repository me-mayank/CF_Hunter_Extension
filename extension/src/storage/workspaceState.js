// A workspace belongs to one Codeforces tab. sessionStorage survives reloads
// and same-tab navigation without mixing window positions across independent tabs.
// The registry in chrome.storage.local remains authoritative for shared rewards.
export const WORKSPACE_STORAGE_KEY = 'hunter_system_workspace_v1';
const TOMBSTONE_TTL = 30 * 86400000;
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const short = (value, limit = 4000) => typeof value === 'string' ? value.slice(0, limit) : undefined;
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 200;
const validLayout = value => {
    if (!isObject(value) || !Number.isFinite(value.left) || !Number.isFinite(value.top) ||
        !Number.isSafeInteger(value.z) || value.z < 0 || value.z > 2147483000) return undefined;
    return { left: value.left, top: value.top, z: value.z, pinned: value.pinned === true,
        ...(value.alertVisible === true ? { alertVisible: true } : {}) };
};

function normalize(record) {
    if (!isObject(record) || !validId(record.id)) return null;
    const layout = validLayout(record.layout);
    const base = { id: record.id, kind: record.kind, ...(layout ? { layout } : {}) };
    if (record.kind === 'main' && record.id === 'main') return base;
    if (record.kind === 'quest' && record.id === 'daily-quest') return base;
    if (record.kind === 'info' && validId(record.infoId) && record.id.startsWith('info:')) {
        return { ...base, infoId: record.infoId };
    }
    if ((record.kind !== 'notice' && record.kind !== 'shared') ||
        !validId(record.key) || record.id !== 'notice:' + record.key) return null;
    // Shared notices persist only placement, not a potentially stale XP receipt.
    if (record.kind === 'shared') return { ...base, key: record.key };
    if (typeof record.title !== 'string') return null;
    return {
        ...base, key: record.key, title: short(record.title, 200),
        message: short(record.message) || '', detail: short(record.detail),
        xp: Number.isFinite(record.xp) ? record.xp : undefined,
        color: short(record.color, 100), explanationId: short(record.explanationId, 100),
        submissionNotice: record.submissionNotice === true
    };
}

let active;
export function initializeWorkspaceStorage(scope, storage) {
    active = null;
    if (!scope) return { hidden: false, maxZ: 0 };
    try { storage ||= globalThis.sessionStorage; } catch { return { hidden: false, maxZ: 0 }; }
    if (!storage) return { hidden: false, maxZ: 0 };
    let raw;
    try { raw = JSON.parse(storage.getItem(WORKSPACE_STORAGE_KEY) || 'null'); } catch {}
    const matching = raw?.version === 1 && raw.scope === scope;
    const records = new Map();
    const dismissed = new Map();
    if (matching) {
        for (const candidate of Array.isArray(raw.records) ? raw.records : []) {
            const record = normalize(candidate);
            if (record) records.set(record.id, record);
        }
        for (const pair of Array.isArray(raw.dismissed) ? raw.dismissed : []) {
            if (Array.isArray(pair) && validId(pair[0]) && Number.isFinite(pair[1]) &&
                pair[1] > Date.now() - TOMBSTONE_TTL && pair[1] <= Date.now()) dismissed.set(pair[0], pair[1]);
        }
        for (const key of dismissed.keys()) records.delete('notice:' + key);
    }
    active = { scope, storage, hidden: matching && raw.hidden === true, records, dismissed };
    flush();
    return { hidden: active.hidden, maxZ: [...records.values()].reduce((max, value) => Math.max(max, value.layout?.z || 0), 0) };
}

function flush() {
    if (!active) return;
    try {
        active.storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({
            version: 1, scope: active.scope, hidden: active.hidden,
            records: [...active.records.values()], dismissed: [...active.dismissed]
        }));
    } catch { /* Storage blocked/full: keep the live UI functional. */ }
}

export function workspaceRecords() { return active ? [...active.records.values()] : []; }
export function savedLayout(id) { return active?.records.get(id)?.layout; }

export function rememberWorkspaceWindow(record) {
    if (!active) return;
    const previous = active.records.get(record.id);
    const next = normalize({ ...record, layout: previous?.layout });
    if (!next || JSON.stringify(previous) === JSON.stringify(next)) return;
    active.records.set(next.id, next);
    flush();
}

export function saveWorkspaceLayout(id, layout) {
    const record = active?.records.get(id);
    const next = validLayout(layout);
    if (!record || !next || JSON.stringify(record.layout) === JSON.stringify(next)) return;
    record.layout = next;
    flush();
}

export function forgetWorkspaceWindow(id) {
    if (active?.records.delete(id)) flush();
}

export function saveWorkspaceHidden(hidden) {
    if (!active) return;
    let changed = active.hidden !== hidden;
    active.hidden = hidden;
    // Also clear overrides for saved shared alerts that have not been
    // reconstructed by the tracker yet (e.g. immediately after a reload).
    for (const record of active.records.values()) {
        if (record.layout?.alertVisible) {
            delete record.layout.alertVisible;
            changed = true;
        }
    }
    if (changed) flush();
}

export function wasSubmissionDismissed(key) {
    const at = active?.dismissed.get(key);
    return Number.isFinite(at) && at > Date.now() - TOMBSTONE_TTL;
}

export function rememberDismissedSubmission(key) {
    if (!active || !validId(key)) return;
    const now = Date.now();
    for (const [oldKey, at] of active.dismissed) {
        if (at <= now - TOMBSTONE_TTL) active.dismissed.delete(oldKey);
    }
    active.dismissed.set(key, now);
    active.records.delete('notice:' + key);
    flush();
}
