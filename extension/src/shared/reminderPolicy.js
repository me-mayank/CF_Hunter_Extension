// Only quiet, non-competitive pages are eligible for an unsolicited reminder.
// Never surface it on problem, contest, standings, status or submission pages.
export function isReminderPage(url) {
    try {
        const page = new URL(url);
        return page.origin === 'https://codeforces.com' &&
            (page.pathname === '/' || /^\/profile\/[^/]+\/?$/.test(page.pathname));
    } catch { return false; }
}
export const REMINDER_PERIOD_MS = 14 * 86400000;
export const REMINDER_SNOOZE_MS = 30 * 86400000;
export const REMINDER_MIN_SOLVES = 20;
export const SUPPORT_URL = 'https://pages.razorpay.com/SupportCFHunterSystemExtension';
export const REVIEW_URL = 'https://chromewebstore.google.com/detail/cf-hunter-system/gjaikjfoofcifpnmonagdcgfcecolkbo/reviews';
