// Device-local, mode/account-scoped, one active daily record (not history).
export const dailyQuestKey = (mode, handle) => 'hunter-daily-quest/' + mode + '/' + handle.toLowerCase();

export function localQuestDate(timestamp = Date.now()) {
    const date = new Date(timestamp);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function currentQuestRecord(record, now = Date.now()) {
    return record?.date === localQuestDate(now) ? record : null;
}

export function validQuestProblem(problem) {
    return Number.isSafeInteger(problem?.contestId) && problem.contestId > 0 &&
        typeof problem.index === 'string' && /^[A-Z][A-Z0-9]{0,15}$/.test(problem.index) &&
        typeof problem.name === 'string' && problem.name.length <= 140 &&
        Number.isInteger(problem.rating) && problem.rating >= 800 && problem.rating <= 3500 && problem.rating % 100 === 0;
}
