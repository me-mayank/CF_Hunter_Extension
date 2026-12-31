import { CF_VERDICT_MAPPING } from '../shared/constants.js';
import { REMINDER_PERIOD_MS, REMINDER_SNOOZE_MS, REMINDER_MIN_SOLVES } from '../shared/reminderPolicy.js';

export const REMINDER_KEY = 'hunter.supportReminder.v1';

// The installation-scoped schedule is local to Chrome. No account data,
// timers, network requests or new permissions are needed. A tiny capped
// list deduplicates verified first solves until the engagement threshold.
export function createSupportReminder(storage, withLock, now = Date.now) {
    const transact = fn => withLock(REMINDER_KEY, async () => {
        const raw = (await storage.get(REMINDER_KEY))[REMINDER_KEY];
        const time = now();
        const state = {
            nextAt: Number.isFinite(raw?.nextAt) && raw.nextAt > 0 ? raw.nextAt : time + REMINDER_PERIOD_MS,
            engaged: raw?.engaged === true,
            solves: Array.isArray(raw?.solves)
                ? [...new Set(raw.solves.filter(id => /^submission-\d+$/.test(id)))].slice(0, REMINDER_MIN_SOLVES) : []
        };
        if (state.engaged || state.solves.length >= REMINDER_MIN_SOLVES) {
            state.engaged = true;
            state.solves = [];
        }
        const result = fn(state, time);
        if (JSON.stringify(raw) !== JSON.stringify(state)) await storage.set({ [REMINDER_KEY]: state });
        return result;
    });
    return {
        initialize() { return transact(() => true); },
        noteVerifiedSolve(mode, notice) {
            // Only a real verified first-solve reward. Estimates, repeats,
            // corrections, delayed-difficulty bonuses and dev previews do not count.
            if (mode !== 'production' || notice?.phase !== 'verified' ||
                !/^submission-\d+$/.test(notice.key) ||
                notice.title !== CF_VERDICT_MAPPING.OK.text ||
                !Number.isFinite(notice.options?.xp) || notice.options.xp <= 0) return Promise.resolve(false);
            return transact(state => {
                if (state.engaged || state.solves.includes(notice.key)) return false;
                state.solves.push(notice.key);
                if (state.solves.length >= REMINDER_MIN_SOLVES) {
                    state.engaged = true;
                    state.solves = [];
                }
                return true;
            });
        },
        claim() {
            return transact((state, time) => {
                if (!state.engaged || time < state.nextAt) return false;
                state.nextAt = time + REMINDER_PERIOD_MS;
                return true;
            });
        },
        snooze() {
            return transact((state, time) => {
                state.nextAt = Math.max(state.nextAt, time + REMINDER_SNOOZE_MS);
                return true;
            });
        }
    };
}
