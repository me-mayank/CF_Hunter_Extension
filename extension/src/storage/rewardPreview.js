import { rewardXP } from '../runtime/rewardXP.js';

// Tab-local, synchronous storage survives navigating from the problem to
// Codeforces' submit/status pages. It is never used to award server XP.
const storageKey = 'cfHunter.rewardPreviews.v1';
const maxEntries = 128;
const maxAge = 24 * 60 * 60 * 1000;

function keyFor({ handle, contest, index }) {
    if (!handle || !/^\d+$/.test(String(contest)) || !/^[A-Z][A-Z0-9]{0,15}$/i.test(index || '')) return null;
    return [handle.toLowerCase(), String(contest), index.toUpperCase()].join('/');
}

function readEntries() {
    try { return JSON.parse(sessionStorage.getItem(storageKey) || '{}') || {}; }
    catch { return {}; }
}

export function getRewardPreview(problem) {
    const key = keyFor(problem);
    if (!key) return null;
    const entry = readEntries()[key];
    return entry && Date.now() - entry.updatedAt <= maxAge ? entry : null;
}

export function saveRewardPreview(problem, details) {
    const key = keyFor(problem);
    if (!key) return;
    const previous = getRewardPreview(problem);
    const entry = { ...previous, ...details, updatedAt: Date.now() };
    // A prior accepted receipt or visible past AC is positive evidence; a
    // checkpoint that has not caught up must not replace it with "unsolved".
    if (previous?.alreadySolved === true) entry.alreadySolved = true;
    entry.xp = estimateReward(entry);
    const entries = readEntries();
    entries[key] = entry;
    const bounded = Object.entries(entries)
        .filter(([, value]) => Date.now() - value.updatedAt <= maxAge)
        .sort(([, a], [, b]) => b.updatedAt - a.updatedAt).slice(0, maxEntries);
    try { sessionStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(bounded))); }
    catch { /* estimates still work without persisted storage */ }
    return entry;
}

export function hunterRatingFrom(profile) {
    const rating = profile?.currentRating ?? profile?.hunterRank?.rating;
    return Number.isFinite(rating) && rating >= 0 ? rating : null;
}

export function estimateReward({ alreadySolved, problemRating, hunterRating, unrated = false } = {}) {
    if (alreadySolved === true) return 0;
    if (unrated) return rewardXP(0, hunterRating);
    if (!Number.isFinite(problemRating) || problemRating <= 0 ||
        !Number.isFinite(hunterRating) || hunterRating < 0) return null;
    return rewardXP(problemRating, hunterRating);
}
