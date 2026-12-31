import { dailyQuestKey, localQuestDate, currentQuestRecord, validQuestProblem } from '../storage/dailyQuest.js';

const validQuest = (data, date) => data?.date === date &&
    Array.isArray(data.problems) && data.problems.length <= 3 && data.problems.every(validQuestProblem) &&
    new Set(data.problems.map(p => p.contestId + ':' + p.index)).size === data.problems.length;
const pendingBackoff = 90_000;
const retryDelay = result => {
    if (result?.status === 503 && Number.isFinite(result.retryAfter) && result.retryAfter > 0) {
        return Math.max(60_000, Math.min(3600_000, result.retryAfter * 1000));
    }
    if (result?.reason === 'NOT_FOUND' || result?.status === 409 || result?.status === 503) return 5 * 60_000;
    if (result?.reason === 'RATE_LIMITED') return 15 * 60_000;
    return 2 * 60_000;
};

// Serialized in the service worker across every same-account tab, persisted
// before sending the request so a worker restart doesn't cause a retry storm.
export function createDailyQuestStore({ storage, withLock, requestQuest, now = Date.now }) {
    const read = async key => currentQuestRecord((await storage.get(key))[key], now());
    return {
        get(mode, handle) {
            const key = dailyQuestKey(mode, handle);
            return withLock(key, async () => {
                const previous = await read(key);
                if (previous?.quest || previous?.retryAt > now()) return previous;
                const date = localQuestDate(now());
                const pending = { date, retryAt: now() + pendingBackoff, reason: 'LOADING' };
                await storage.set({ [key]: pending });
                let result;
                try { result = await requestQuest(mode, handle, date); } catch {}
                // A response arriving after local midnight must not replace
                // the new day's quest.
                if (localQuestDate(now()) !== date) return null;
                let record;
                if (result?.ok && validQuest(result.data, date)) {
                    const { rating, problems } = result.data;
                    record = { date, quest: { date, rating, assignedAt: now(),
                        problems: problems.map(({ contestId, index, name, rating }) => ({ contestId, index, name, rating })) } };
                } else {
                    record = { date, retryAt: now() + retryDelay(result),
                        reason: result?.reason === 'NOT_FOUND' || result?.status === 409 ? 'HUNTER_NOT_READY' : 'UNAVAILABLE' };
                }
                await storage.set({ [key]: record });
                return record;
            });
        },
        async noteVerified(mode, handle, intent, receipt) {
            if (receipt?.status !== 'VERIFIED' || receipt.verdict !== 'OK' ||
                !Number.isSafeInteger(receipt.id) || receipt.id <= 0 || receipt.id !== intent?.id) return false;
            const key = dailyQuestKey(mode, handle);
            // No quest on this device? Don't wait behind a pending generation
            // or perform any writes. The XP receipt is independent of quests.
            if (!(await read(key))?.quest) return false;
            return withLock(key, async () => {
                const record = await read(key);
                if (!record?.quest || !Number.isFinite(intent.started) ||
                    localQuestDate(intent.started) !== record.date) return false;
                const index = typeof intent.index === 'string' ? intent.index.toUpperCase() : null;
                const match = record.quest.problems.find(p => p.contestId === Number(intent.contest) && p.index === index);
                if (!match || match.completedAt) return false;
                match.completedAt = now();
                match.submissionId = receipt.id;
                // Ordinary XP is unaffected, including a verified repeat AC
                // if a checkpoint missed a solve just before assignment.
                await storage.set({ [key]: record });
                return true;
            });
        }
    };
}
