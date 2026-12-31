// A published difficulty rating is the practice signal. Unknown/unrated
// problems, contest overview, standings, status and submissions remain excluded.
export function isReminderProblemRoute(url) {
    try {
        const page = new URL(url);
        return page.origin === 'https://codeforces.com' &&
            /^(?:\/problemset\/problem\/\d+|\/(?:contest|gym)\/\d+\/problem)\/[A-Za-z0-9]+\/?$/.test(page.pathname);
    } catch { return false; }
}
export function isReminderPage(url, problemRating) {
    try {
        const page = new URL(url);
        if (page.origin !== 'https://codeforces.com') return false;
        if (page.pathname === '/' || /^\/profile\/[^/]+\/?$/.test(page.pathname)) return true;
        return isReminderProblemRoute(url) && Number.isSafeInteger(problemRating) && problemRating > 0;
    } catch { return false; }
}
export const REMINDER_PERIOD_MS = 14 * 86400000;
export const REMINDER_SNOOZE_MS = 30 * 86400000;
export const REMINDER_MIN_SOLVES = 20;
export const SUPPORT_URL = 'https://pages.razorpay.com/SupportCFHunterSystemExtension';
export const REVIEW_URL = 'https://chromewebstore.google.com/detail/cf-hunter-system/gjaikjfoofcifpnmonagdcgfcecolkbo/reviews';
