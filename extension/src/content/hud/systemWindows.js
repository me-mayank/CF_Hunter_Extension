import { translateRank, formatNumber } from '../../shared/terminology.js';
import { bringForward, enableDragging, registerWindow, unregisterWindow, setWindowOpen, isWindowVisible, replayWindow, restoreWorkspace, isWorkspaceHidden } from './floatingWindow.js';
import { SystemFrame } from '../components/SystemFrame.js';
import { SystemHeader } from '../components/SystemHeader.js';
import { systemTokens, typography, ensureSystemFont, SYSTEM_FONT_STACK } from '../components/sharedStyles.js';
import { scrapeLoggedInHandle } from '../scrapers/profileScraper.js';
import { scrapeProblem } from '../scrapers/problemScraper.js';
import { getBackendMode, CF_VERDICT_MAPPING } from '../../shared/constants.js';
import { getInfoDefinition, getInfoId } from './infoCatalog.js';
import { isReminderPage, isReminderProblemRoute, SUPPORT_URL, REVIEW_URL } from '../../shared/reminderPolicy.js';
import { workspaceRecords, rememberWorkspaceWindow, forgetWorkspaceWindow, rememberDismissedSubmission, wasSubmissionDismissed } from '../../storage/workspaceState.js';
import { dailyQuestKey, currentQuestRecord, localQuestDate, validStoredQuestProblem } from '../../storage/dailyQuest.js';
import { alignSystemBadge } from './hudRoot.js';

const notices = new Map();
// Acknowledgement also survives a reload; a different correction key can still open.
const dismissedSubmissions = new Set();
const infoWindows = new Map();
let nextNoticeId = 0;
let reminderWindow = null;

function makeWindow({ title, onClosed, info = false, wide = false, workspaceId, footerLabel = 'ACKNOWLEDGE' }) {
    const quest = workspaceId === 'daily-quest';
    // Use the actual HUD shell, not a second approximation of its visual style.
    ensureSystemFont();
    const frame = new SystemFrame({ compact: true });
    const panel = frame.element;
    panel.className = 'hunter-system-window';
    panel.style.cssText = 'position:fixed;width:' + (wide ? 'min(600px, calc(100vw - 24px))' : 'clamp(270px,28vw,380px)') +
        ';max-width:calc(100vw - 24px);max-height:90vh;visibility:hidden;';

    panel.setAttribute('role', info ? 'dialog' : 'region');
    panel.setAttribute('aria-label', title);

    // Every SYSTEM projection is explicitly dismissed by its own controls.
    // No automatic close timer, even for failed verdicts or level-up notices.
    let closing = false;
    const close = async () => {
        if (closing) return;
        closing = true;
        try { onClosed?.(); } catch { /* Dismiss the UI even if a worker is unavailable. */ }
        try { await setWindowOpen(panel, false); }
        catch { /* animation may be interrupted by navigation */ }
        finally { unregisterWindow(panel); panel.remove(); }
    };
    const body = document.createElement('div');
    const shadow = body.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
        <style>
            ${systemTokens}
            ${typography}
            :host { display:flex; flex-direction:column; min-width:0; min-height:0; }
            #header { flex-shrink:0; }
            .body { padding:8px 0 4px; font:15px/1.6 var(--sys-font-secondary); color:var(--sys-text); }
            .notice { text-align:center; padding:6px 0 4px; }
            .verdict { font:700 17px/1.35 var(--sys-font-primary); letter-spacing:1px;
                margin:0 0 12px; overflow-wrap:anywhere; text-shadow:0 0 12px var(--sys-glow-subtle); }
            .reward { font:700 30px/1.2 var(--sys-font-primary); letter-spacing:1px; margin:8px 0; }
            .detail { font:14px/1.5 var(--sys-font-secondary); color:var(--sys-text-label); overflow-wrap:anywhere; }
            /* A single, themed scroll surface only when the content really cannot
               fit. Header and acknowledge action stay outside the scroll region. */
            .info {
                min-height:0; flex:0 1 auto; max-height:max(84px, calc(90dvh - 148px));
                overflow-y:auto; overflow-x:hidden; text-align:left; overflow-wrap:anywhere;
                overscroll-behavior:contain; scrollbar-width:thin;
                scrollbar-color:#b46cff rgba(157,0,255,.08);
                padding:2px 2px 4px 0;
            }
            .info::-webkit-scrollbar { width:5px; }
            .info::-webkit-scrollbar-track { background:rgba(157,0,255,.08); border-radius:6px; }
            .info::-webkit-scrollbar-thumb {
                background:linear-gradient(180deg,#d4a0ff,#9d00ff); border-radius:6px;
            }
            .info:focus-visible { outline:1px solid var(--sys-glow); outline-offset:-1px; }
            .skill-guide { font:14px/1.45 var(--sys-font-secondary); }
            .skill-guide p { margin:0; }
            .skill-guide .guide-lead { color:var(--sys-text-label); margin-bottom:10px; }
            .skill-list {
                display:grid; grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));
                gap:8px; margin:0 0 12px;
            }
            .skill-item {
                min-width:0; padding:7px 8px; background:rgba(157,0,255,.065);
                border:1px solid rgba(196,102,255,.18); border-left:2px solid #b46cff;
            }
            .skill-item dt {
                margin:0 0 4px; font-size:12px; line-height:1.3; letter-spacing:.65px;
                font-weight:700; color:#e8caff;
            }
            .skill-item dd { margin:0; font-size:12.5px; line-height:1.4; color:var(--sys-text); }
            .skill-guide .guide-note {
                color:var(--sys-text-label); font-size:12.5px; line-height:1.45;
            }
            .architect-note { padding: 6px 8px 10px; line-height: 1.7; }
            .architect-note p { margin: 0 0 14px; }
            .architect-note .welcome { font: 700 18px/1.4 var(--sys-font-primary); color: var(--sys-text); letter-spacing: 1px; }
            .architect-signature { padding: 14px 0 10px; border-top: 1px solid var(--sys-frame-secondary); }
            .architect-name { font: 700 20px/1.45 var(--sys-font-primary); color: var(--sys-text); }
            .architect-links { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 2px; }
            .architect-links .system-action {
                flex:1 1 120px; width:auto; min-width:0; padding:8px 10px; text-transform:uppercase;
            }
            .architect-support { margin-top:14px; }
            .architect-rating { margin-top:8px; }
            .support-reminder { display:flex; flex-direction:column; gap:10px; text-align:center; padding:6px 4px; }
            .support-reminder p { margin:0 0 4px; }
            .system-action.reminder-snooze {
                align-self:center; width:auto; min-height:32px; padding:6px 10px;
                font-size:12px; letter-spacing:0; color:var(--sys-text-label);
            }
            .reminder-status:empty { display:none; }
            .reminder-status { font-size:12px; color:var(--sys-color-warning); }
            .reminder-snooze:disabled { opacity:.6; cursor:wait; }
            .quest-overview { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; color:var(--sys-text-label); }
            .quest-count { color:var(--sys-text-violet); font-size:18px; }
            .quest-count.complete { color:var(--sys-color-level); }
            .quest-progress { height:5px; background:var(--sys-frame-secondary); margin:0 0 14px; overflow:hidden; }
            .quest-progress > div { height:100%; background:var(--sys-glow); box-shadow:0 0 10px var(--sys-glow); }
            .quest-progress.complete > div { background:var(--sys-color-level); }
            .quest-list { display:grid; gap:10px; }
            /* A consistent medium action column: 40px controls on breathing
               72px+ rows, not tiny text-sized buttons or stretched bars. */
            .quest-row {
                display:grid; grid-template-columns:minmax(0,1fr) clamp(104px, 25%, 136px); align-items:center;
                gap:14px; border:1px solid var(--sys-frame-secondary); border-left:2px solid var(--sys-glow);
                min-height:72px; padding:12px 14px; background:rgba(157,0,255,.065);
            }
            .quest-row.complete { border-left-color:var(--sys-color-level); background:rgba(88,242,126,.045); }
            .quest-name { color:var(--sys-text); font:700 16px/1.4 var(--sys-font-primary); overflow-wrap:anywhere; }
            .quest-meta { color:var(--sys-text-label); font-size:13px; margin-top:4px; }
            .quest-row .system-action.quest-engage {
                width:100%; min-height:40px; padding:8px 12px;
                font:600 14px/1.25 var(--sys-font-secondary); letter-spacing:.65px;
            }
            .quest-row .quest-engage::before { background-color:var(--sys-glow); }
            .quest-row .quest-engage::after {
                background:linear-gradient(135deg, rgba(95,39,152,.58), var(--sys-frame-dark));
            }
            .quest-cleared {
                display:flex; align-items:center; justify-content:center; min-height:40px;
                font:600 13px/1.25 var(--sys-font-secondary); color:var(--sys-color-level);
                letter-spacing:.35px; text-align:center; white-space:nowrap;
            }
            .quest-note { margin:14px 0 0; color:var(--sys-text-label); font-size:13px; }
            .quest-status { color:var(--sys-text-label); margin:8px 0 12px; text-align:center; }
            .quest-status-actions { display:flex; justify-content:center; flex-wrap:wrap; gap:10px; margin:14px 0 2px; }
            .quest-status-actions .system-action {
                width:auto; min-width:min(116px,100%); max-width:100%; min-height:40px;
                padding:8px 16px; font:600 14px/1.25 var(--sys-font-secondary); letter-spacing:.65px;
            }
            .quest-status-actions .quest-profile { min-width:min(200px,100%); }
            .window-footer.quest-footer { justify-content:flex-end; margin-top:16px; padding-top:12px; }
            .quest-footer .system-action {
                width:min(144px,100%); min-height:40px; padding:8px 14px;
                font:400 14px/1.25 var(--sys-font-secondary); letter-spacing:.65px; color:var(--sys-text-label);
            }
            .quest-footer .system-action::before { background-color:var(--sys-frame-secondary); }
            .quest-footer .system-action:hover::before, .quest-footer .system-action:focus-visible::before { background-color:var(--sys-glow); }
            @media(max-width:360px) {
                .quest-row { grid-template-columns:minmax(0, 1fr); gap:10px; padding:10px; }
                .quest-row .system-action.quest-engage, .quest-cleared { width:min(136px,100%); justify-self:end; }
            }
            .window-footer {
                display:flex; flex-shrink:0; justify-content:center; margin-top:12px;
                padding-top:12px; border-top:var(--sys-border-inner) solid var(--sys-frame-secondary);
            }
            /* A miniature SYSTEM frame: dark glass, fine purple rails and
               chamfered corners, not a conventional filled web button. */
            .system-action {
                appearance:none; position:relative; isolation:isolate;
                display:flex; align-items:center; justify-content:center; box-sizing:border-box;
                width:100%; min-height:44px; padding:10px 14px;
                background:transparent; border:0; border-radius:0;
                color:var(--sys-text);
                /* Match the HUD action/label font instead of the title font. */
                font:400 15px/1.4 var(--sys-font-secondary); letter-spacing:1px;
                text-shadow:0 0 8px var(--sys-glow-subtle);
                cursor:pointer; text-align:center; text-decoration:none; overflow-wrap:anywhere;
            }
            .system-action::before, .system-action::after {
                content:''; position:absolute; pointer-events:none;
                transition:background-color .15s, box-shadow .15s;
            }
            .system-action::before {
                inset:0; z-index:-2;
                background-color:var(--sys-glass-border);
                clip-path:polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px),
                    calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px);
            }
            .system-action::after {
                inset:1px; z-index:-1;
                background-color:var(--sys-frame-dark);
                clip-path:polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px),
                    calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px);
                box-shadow:inset 0 0 12px var(--sys-glow-subtle);
            }
            .system-action:hover::before, .system-action:focus-visible::before {
                background-color:var(--sys-text);
            }
            .system-action:hover::after, .system-action:focus-visible::after {
                box-shadow:inset 0 0 24px var(--sys-frame-secondary);
            }
            .system-action:active::after {
                box-shadow:inset 0 0 30px var(--sys-frame-secondary);
            }
            .system-action:focus-visible {
                outline:1px solid var(--sys-text); outline-offset:3px;
            }
            @media(prefers-reduced-motion:reduce) {
                .system-action::before, .system-action::after { transition:none; }
            }
            .glitching { animation:notice-glitch .2s steps(3); }
            @keyframes notice-glitch {
                25% { transform:translateX(-2px); filter:drop-shadow(2px 0 #ff6666) drop-shadow(-2px 0 #00ffff); }
                75% { transform:translateX(2px); filter:drop-shadow(-2px 0 #ff6666) drop-shadow(2px 0 #00ffff); }
            }
            @media(prefers-reduced-motion:reduce) { .glitching { animation:none; } }
        </style>
        <div id="header"></div>
        <div class="body ${info ? 'info' : 'notice'}"></div>
        <div class="window-footer${quest ? ' quest-footer' : ''}"><button class="acknowledge system-action" type="button">${footerLabel}</button></div>`;
    shadow.querySelector('.acknowledge').onclick = close;
    let explanation = getInfoDefinition('SYSTEM REWARD');
    const header = new SystemHeader(title, {
        onClose: close,
        onInfo: info ? undefined : () => showSystemInfo(explanation.title, explanation.message)
    });
    const setExplanation = value => {
        const definition = value && getInfoDefinition(getInfoId(value.title, value.message));
        if (definition) explanation = definition;
    };
    shadow.getElementById('header').appendChild(header.element);
    const content = shadow.querySelector('.body');
    if (!info) content.setAttribute('role', 'status');
    else {
        // Overflow remains keyboard accessible, including on smaller screens.
        content.setAttribute('tabindex', '0');
        content.setAttribute('aria-label', title + ' details');
    }
    frame.appendChild(body);
    // All chrome, traveling glow, purple glass, and corners come from SystemFrame.
    // Let each window be independently draggable and brought forward.
    document.body.appendChild(panel);
    header.grip.style.cursor = 'grab';
    const glitch = () => {
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            content.classList.add('glitching');
            setTimeout(() => content.classList.remove('glitching'), 220);
        }
    };
    enableDragging(panel, header.grip, glitch);
    let opening;
    function replay() {
        opening = replayWindow(panel);
        return opening;
    }
    function open() {
        opening = registerWindow(panel, { workspaceId });
        return opening;
    }
    return {
        panel, content, close, open, setExplanation, replay,
        glitchAfterOpening: () => (opening || Promise.resolve()).then(() => {
            if (!closing && isWindowVisible(panel)) glitch();
        })
    };
}

function updateNotice(window, title, message, { color, xp, detail, explanation } = {}) {
    window.setExplanation(explanation);
    const content = window.content;
    content.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'verdict';
    heading.textContent = title;
    heading.style.color = color || 'var(--sys-glow)';
    content.appendChild(heading);
    if (Number.isFinite(xp)) {
        const reward = document.createElement('div');
        reward.className = 'reward';
        reward.style.color = 'var(--sys-color-level)';
        reward.textContent = '+' + formatNumber(xp) + ' XP';
        content.appendChild(reward);
    }
    if (message || detail) {
        const description = document.createElement('div');
        description.className = 'detail';
        description.textContent = detail || message;
        content.appendChild(description);
    }

}

export function showSystemWindow(title, message, options = {}) {
    const key = options.key ?? 'notice-' + (globalThis.crypto?.randomUUID?.() || (Date.now() + '-' + ++nextNoticeId));
    if (dismissedSubmissions.has(key) || wasSubmissionDismissed(key)) return null;
    const workspaceId = 'notice:' + key;
    let window = notices.get(key);
    const isNew = !window;
    if (isNew) {
        window = makeWindow({
            title: 'SYSTEM ALERT', workspaceId,
            onClosed: () => {
                notices.delete(key);
                if (window.submissionNotice) {
                    dismissedSubmissions.add(key);
                    rememberDismissedSubmission(key);
                }
                forgetWorkspaceWindow(workspaceId);
                window.onAcknowledge?.();
            }
        });
        notices.set(key, window);
    }
    window.submissionNotice ||= options.submissionNotice === true;
    window.sharedNotice ||= options.sharedNotice === true;
    if (options.explanation) window.explanationId = getInfoId(options.explanation.title, options.explanation.message);
    if (options.onAcknowledge) window.onAcknowledge = options.onAcknowledge;
    rememberWorkspaceWindow(window.sharedNotice
        ? { id: workspaceId, kind: 'shared', key }
        : { id: workspaceId, kind: 'notice', key, title, message, detail: options.detail,
            xp: options.xp, color: options.color, explanationId: window.explanationId, submissionNotice: window.submissionNotice });
    updateNotice(window, title, message, options);
    if (isNew) window.open();
    return window;
}

export function dismissSystemWindow(key) {
    // Another tab may acknowledge while this document has not rendered the
    // notice yet. Remove the layout and suppress a racing stale delivery too.
    dismissedSubmissions.add(key);
    rememberDismissedSubmission(key);
    forgetWorkspaceWindow('notice:' + key);
    const window = notices.get(key);
    if (!window) return;
    window.onAcknowledge = null;
    window.close();
}

// A successful registry read proves that a saved, undisplayed shared layout
// without a matching receipt is stale. Do not touch windows already delivered
// by a foreground message while the read was in flight.
export function reconcileSharedLayouts(keys) {
    const present = new Set(keys);
    for (const record of workspaceRecords()) {
        if (record.kind === 'shared' && !present.has(record.key) && !notices.has(record.key)) {
            forgetWorkspaceWindow(record.id);
        }
    }
}

export function getMilestones(oldProfile, newProfile) {
    // Calibration is not a reward. Never compare different engine versions,
    // or cached data belonging to a different Hunter.
    if (!oldProfile?.handle || !newProfile?.handle ||
        oldProfile.handle?.toLowerCase() !== newProfile.handle?.toLowerCase() ||
        !oldProfile.metadata?.engineVersion ||
        oldProfile.metadata.engineVersion !== newProfile.metadata?.engineVersion) return [];
    const milestones = [];
    const oldLevel = oldProfile.hunterLevel || 0;
    const newLevel = newProfile.hunterLevel || 0;
    if (newLevel > oldLevel) {
        milestones.push({
            title: 'LEVEL UP',
            message: 'Hunter Level ' + oldLevel + ' → ' + newLevel,
            options: { color: 'var(--sys-color-level)', explanation: getInfoDefinition('LEVEL_REWARD') }
        });
    }
    const oldRank = translateRank(oldProfile.hunterRank?.rating);
    const newRank = translateRank(newProfile.hunterRank?.rating);
    if (Number.isFinite(oldRank.tier) && newRank.tier > oldRank.tier) {
        milestones.push({ title: 'HUNTER PROMOTION', message: 'Rank upgraded to ' + newRank.label.toUpperCase() + '!',
            options: { color: 'var(--sys-color-level)', explanation: getInfoDefinition('RANK_REWARD') } });
    }
    return milestones;
}

export function checkMilestones(oldProfile, newProfile) {
    const signedIn = scrapeLoggedInHandle()?.toLowerCase();
    if (!signedIn || signedIn !== newProfile?.handle?.toLowerCase()) return;
    for (const { title, message, options } of getMilestones(oldProfile, newProfile)) {
        showSystemWindow(title, message, options);
    }
}

export function showSystemInfo(title, message, { wide, reveal = false, infoId = getInfoId(title, message) } = {}) {
    const definition = getInfoDefinition(infoId);
    if (reveal) restoreWorkspace();
    const existing = infoWindows.get(title);
    if (existing) {
        bringForward(existing.panel);
        return existing;
    }
    const workspaceId = 'info:' + title;
    const window = makeWindow({
        title,
        info: true,
        wide: wide ?? definition?.wide ?? false,
        workspaceId,
        onClosed: () => {
            infoWindows.delete(title);
            forgetWorkspaceWindow(workspaceId);
        }
    });
    // Rich HTML is authored only by the extension; storage holds a catalog ID,
    // not markup that the host page could tamper with.
    window.content.innerHTML = message ?? definition?.message ?? '';
    if (definition) rememberWorkspaceWindow({ id: workspaceId, kind: 'info', infoId });
    infoWindows.set(title, window);
    window.open();
    return window;
}

export function restoreSavedWindows() {
    const restored = [];
    for (const record of workspaceRecords()) {
        if (record.kind === 'info') {
            const definition = getInfoDefinition(record.infoId);
            if (definition && record.id === 'info:' + definition.title) {
                restored.push(showSystemInfo(definition.title, undefined, { infoId: record.infoId }));
            } else forgetWorkspaceWindow(record.id);
        } else if (record.kind === 'notice') {
            const projection = showSystemWindow(record.title, record.message, {
                key: record.key, xp: record.xp, color: record.color, detail: record.detail,
                explanation: getInfoDefinition(record.explanationId), submissionNotice: record.submissionNotice
            });
            if (projection) restored.push(projection);
        }
        // Shared rewards are restored by TRACKER_LIST, with fresh authoritative
        // content, original layout and acknowledgement callbacks.
    }
    return restored;
}

export function showArchitectNote({ reveal = true } = {}) {
    return showSystemInfo('FROM THE ARCHITECT', undefined, { reveal });
}

// The first visible Codeforces document after a fresh install consumes the
// welcome marker. Manual opens never depend on storage or server availability.
let architectRegistered = false;
export function registerArchitectNote() {
    if (architectRegistered) return;
    architectRegistered = true;
    document.addEventListener('hunter-system-architect-note', () => showArchitectNote());
    let checking = false, checked = false;
    const welcome = async () => {
        if (checking || checked || document.hidden) return;
        checking = true;
        try {
            const claimed = await chrome.runtime.sendMessage({ type: 'CLAIM_ARCHITECT_WELCOME' });
            if (claimed) showArchitectNote({ reveal: false });
            checked = true;
        } catch (error) {
            console.warn('Hunter System: architect welcome check deferred', error);
        } finally { checking = false; }
    };
    document.addEventListener('visibilitychange', welcome);
    welcome();
}

// The periodic reminder is intentionally not a persisted workspace panel:
// navigating away or reloading dismisses it for the normal cooldown, so it
// cannot follow a hunter into a contest or an unrated problem.
export function showSupportReminder({ preview = false, problemRating } = {}) {
    if (reminderWindow) return reminderWindow;
    const projection = makeWindow({
        title: 'SYSTEM UPGRADE', info: true, footerLabel: 'NOT NOW',
        onClosed: () => { if (reminderWindow === projection) reminderWindow = null; }
    });
    reminderWindow = projection;
    projection.content.innerHTML = `
        <div class="support-reminder">
            <p>The SYSTEM has been tracking your progress. If you've enjoyed the experience, help the Architect build what's next, or share your feedback on the Chrome Web Store.</p>
            <a class="system-action" href="${SUPPORT_URL}" target="_blank" rel="noopener noreferrer" title="Opens the Razorpay contribution page" aria-label="Want more features? Open the Razorpay contribution page">Want more features?</a>
            <a class="system-action" href="${REVIEW_URL}" target="_blank" rel="noopener noreferrer">Rate on Chrome Web Store</a>
            <button class="system-action reminder-snooze" type="button">Don't show this for 30 days</button>
            <div class="reminder-status" role="status"></div>
        </div>`;
    const snooze = projection.content.querySelector('.reminder-snooze');
    const status = projection.content.querySelector('.reminder-status');
    snooze.onclick = async () => {
        if (preview) { await projection.close(); return; }
        snooze.disabled = true;
        status.textContent = '';
        try {
            if (await chrome.runtime.sendMessage({ type: 'SNOOZE_SUPPORT_REMINDER', ...(problemRating ? { problemRating } : {}) }) === true) {
                await projection.close();
                return;
            }
        } catch {}
        snooze.disabled = false;
        status.textContent = 'Could not save the reminder preference. Try again.';
    };
    projection.open();
    return projection;
}

export function registerSupportReminder({ mode, handle } = {}) {
    // Only signed-in production hunters on quiet pages or rated practice
    // problems. Read the published difficulty from the existing page DOM.
    if (mode !== 'production' || !handle || handle === 'guest') return;
    const url = window.location.href;
    const problemRating = isReminderProblemRoute(url) ? scrapeProblem().rating : undefined;
    if (!isReminderPage(url, problemRating)) return;
    let checking = false, shown = false;
    const eligible = () => !document.hidden && document.hasFocus() && !isWorkspaceHidden() &&
        !notices.size && !infoWindows.size && !reminderWindow;
    const check = async () => {
        if (checking || shown || !eligible()) return;
        checking = true;
        try {
            const claimed = await chrome.runtime.sendMessage({ type: 'CLAIM_SUPPORT_REMINDER', ...(problemRating ? { problemRating } : {}) });
            if (claimed === true) {
                shown = true;
                // If the user begins another interaction during the local
                // storage read, skip the reminder rather than interrupt it.
                if (eligible()) showSupportReminder({ problemRating });
            }
        } catch {}
        finally { checking = false; }
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    // Let first-install onboarding and the existing local XP recovery finish.
    setTimeout(check, 1200);
}

// The quest is generated automatically on the first visible visit, but its
// window opens only on demand. Available on every Codeforces page, including
// pages with no main analysis HUD. State updates arrive through browser storage.
export function registerDailyQuests({ mode, handle } = {}) {
    if (!mode || !/^[a-z0-9_.-]{1,24}$/.test(handle || '') || handle === 'guest') return;
    if (document.getElementById('hunter-daily-quest-launcher')) return;
    const workspaceId = 'daily-quest';
    const key = dailyQuestKey(mode, handle);
    let record = null, projection = null, loading = false, scheduled = false;
    const launcher = document.createElement('button');
    launcher.id = 'hunter-daily-quest-launcher';
    launcher.type = 'button';
    launcher.setAttribute('aria-label', 'Open daily quest');
    launcher.setAttribute('aria-expanded', 'false');
    launcher.textContent = 'QUEST';
    const style = document.createElement('style');
    style.textContent = `
        #hunter-daily-quest-launcher {
            position:relative; z-index:2147483000; display:inline-flex; align-items:center; justify-content:center;
            height:26px; padding:0 10px; margin:0; box-sizing:border-box; vertical-align:middle; appearance:none;
            background:rgba(157,0,255,.09); border:1px solid rgba(157,0,255,.55); border-left:3px solid #9d00ff;
            color:#8b00d4; font:700 13px ${SYSTEM_FONT_STACK}; letter-spacing:1px; cursor:pointer;
            border-radius:0; white-space:nowrap; box-shadow:0 0 9px rgba(157,0,255,.15);
        }
        #hunter-daily-quest-launcher:hover, #hunter-daily-quest-launcher:focus-visible {
            background:rgba(157,0,255,.16); border-color:#9d00ff;
        }
        #hunter-daily-quest-launcher[data-complete="true"] { color:#218047; border-color:#218047; background:rgba(33,128,71,.09); }
        .hunter-daily-quest-nav { display:inline-flex; align-items:center; vertical-align:middle; line-height:normal; }
    `;
    document.head.appendChild(style);
    ensureSystemFont();
    const nav = document.querySelector('.menu-list.main-menu-list');
    if (nav) {
        const li = document.createElement('li');
        li.className = 'hunter-daily-quest-nav';
        li.appendChild(launcher);
        nav.appendChild(li);
        const reference = nav.querySelector('li > a');
        const align = () => alignSystemBadge(launcher, reference);
        align();
        window.addEventListener('resize', align);
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(align);
            observer.observe(nav);
            observer.observe(launcher);
        }
        document.fonts?.ready.then(align);
    } else {
        launcher.style.position = 'fixed';
        launcher.style.bottom = '20px';
        launcher.style.left = '20px';
        document.body.appendChild(launcher);
    }

    const elem = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const render = () => {
        const current = currentQuestRecord(record);
        const quest = current?.quest;
        const problems = Array.isArray(quest?.problems) ? quest.problems.filter(validStoredQuestProblem) : [];
        const done = problems.filter(p => p.completedAt).length;
        const complete = problems.length > 0 && done === problems.length;
        launcher.textContent = problems.length ? 'QUEST ' + done + '/' + problems.length : 'QUEST';
        launcher.setAttribute('data-complete', String(complete));
        if (!projection) return;
        const content = projection.content;
        content.replaceChildren();
        if (!quest) {
            let message = 'Requesting your daily quest…';
            if (!loading && current?.reason === 'HUNTER_NOT_READY') message = 'Complete your Hunter profile analysis first. Daily quests will be available once your checkpoint is ready.';
            else if (!loading && current?.reason && current.reason !== 'LOADING') message = 'Daily quest unavailable. Your ordinary XP and Hunter progression are unaffected.';
            else if (!loading && current?.retryAt <= Date.now()) message = 'Daily quest request pending. You can try again.';
            content.appendChild(elem('p', 'quest-status', message));
            if (!loading && current?.retryAt > Date.now()) {
                content.appendChild(elem('p', 'quest-note', 'Next retry available at ' + new Date(current.retryAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.'));
            }
            const actions = elem('div', 'quest-status-actions');
            if (current?.reason === 'HUNTER_NOT_READY') {
                const profile = elem('a', 'system-action quest-profile', 'OPEN HUNTER PROFILE');
                profile.href = 'https://codeforces.com/profile/' + encodeURIComponent(handle);
                actions.appendChild(profile);
            }
            if (!loading) {
                const retry = elem('button', 'system-action quest-retry', 'RETRY');
                retry.type = 'button';
                retry.onclick = load;
                actions.appendChild(retry);
            }
            if (actions.children.length) content.appendChild(actions);
            return;
        }
        const overview = elem('div', 'quest-overview');
        overview.appendChild(elem('span', '', localQuestDate() + ' · Daily targets'));
        overview.appendChild(elem('strong', 'quest-count' + (complete ? ' complete' : ''), done + ' / ' + problems.length + ' cleared'));
        content.appendChild(overview);
        const progress = elem('div', 'quest-progress' + (complete ? ' complete' : ''));
        progress.setAttribute('role', 'progressbar');
        progress.setAttribute('aria-label', 'Daily quest completion');
        progress.setAttribute('aria-valuemin', '0');
        progress.setAttribute('aria-valuemax', String(problems.length || 1));
        progress.setAttribute('aria-valuenow', String(done));
        const fill = elem('div');
        fill.style.width = (problems.length ? done / problems.length * 100 : 0) + '%';
        progress.appendChild(fill);
        content.appendChild(progress);
        const list = elem('div', 'quest-list');
        for (const problem of problems) {
            const row = elem('div', 'quest-row' + (problem.completedAt ? ' complete' : ''));
            const summary = elem('div');
            summary.appendChild(elem('div', 'quest-name', problem.name));
            summary.appendChild(elem('div', 'quest-meta', problem.contestId + problem.index + ' · Rating ' + problem.rating));
            row.appendChild(summary);
            if (problem.completedAt) row.appendChild(elem('span', 'quest-cleared', '✓ CLEARED'));
            else {
                const link = elem('a', 'system-action quest-engage', 'ENGAGE');
                link.href = 'https://codeforces.com/problemset/problem/' + problem.contestId + '/' + encodeURIComponent(problem.index);
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.setAttribute('aria-label', 'Solve ' + problem.name);
                row.appendChild(link);
            }
            list.appendChild(row);
        }
        content.appendChild(list);
        if (!problems.length) content.appendChild(elem('p', 'quest-status', 'No unsolved targets near your rating in the current catalogue. Check again tomorrow.'));
        else content.appendChild(elem('p', 'quest-note', complete
            ? 'DAILY QUEST CLEARED. Your training is complete for today.'
            : 'Solve the assigned problems to clear the quest. Standard XP rewards apply. Resets at local midnight.'));
    };
    async function load() {
        if (loading || document.hidden) return;
        loading = true;
        try {
            record = currentQuestRecord((await chrome.storage.local.get(key))[key]);
            render();
            if (record?.quest || record?.retryAt > Date.now()) return;
            const response = await chrome.runtime.sendMessage({ type: 'GET_DAILY_QUEST', mode, handle });
            record = currentQuestRecord((await chrome.storage.local.get(key))[key]) || currentQuestRecord(response);
            if (!record) record = { date: localQuestDate(), reason: 'UNAVAILABLE' };
        } catch {} finally { loading = false; render(); }
    }
    function open(reveal = true) {
        if (reveal) restoreWorkspace();
        if (projection) { bringForward(projection.panel); if (reveal) void load(); return; }
        projection = makeWindow({ title: 'DAILY QUEST', wide: true, info: true, workspaceId, footerLabel: 'CLOSE',
            onClosed: () => { projection = null; forgetWorkspaceWindow(workspaceId); launcher.setAttribute('aria-expanded', 'false'); } });
        rememberWorkspaceWindow({ id: workspaceId, kind: 'quest' });
        launcher.setAttribute('aria-expanded', 'true');
        render();
        projection.open();
        if (reveal) void load();
    }
    launcher.onclick = () => open();
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !Object.hasOwn(changes, key)) return;
        record = currentQuestRecord(changes[key].newValue);
        render();
    });
    const schedule = () => {
        if (document.hidden || scheduled) return;
        scheduled = true;
        // Gentle jitter for a simultaneous spike of foreground tab visits.
        setTimeout(() => { scheduled = false; void load(); }, 1200 + Math.random() * 1800);
    };
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener('focus', schedule);
    if (workspaceRecords().some(row => row.id === workspaceId && row.kind === 'quest')) open(false);
    // Restore completed targets immediately from the local device before
    // the deferred generation path. No network work for a saved quest.
    chrome.storage.local.get(key).then(data => {
        record = currentQuestRecord(data[key]);
        render();
    }).catch(() => {});
    schedule();
}

export function showSkillsRequiredInfo() {
    return showSystemInfo('SKILLS REQUIRED');
}

// Developer previews exercise the real projection components, without creating
// a submission, changing a profile, or sending anything to the engine.
export function registerProjectionPreviews() {
    chrome.runtime.onMessage.addListener((request, _sender, respond) => {
        if (request.type !== 'PREVIEW_SYSTEM_WINDOW') return;
        getBackendMode().then(mode => {
            if (mode === 'production') { respond({ ok: false }); return; }
            const xp = () => showSystemWindow(CF_VERDICT_MAPPING.OK.text, 'Preview only',
                { key: 'preview-xp', xp: 50, detail: 'Preview · first solve', color: CF_VERDICT_MAPPING.OK.color });
            const level = () => showSystemWindow('LEVEL UP', 'Preview · Hunter Level 12 → 13',
                { key: 'preview-level', color: 'var(--sys-color-level)' });
            switch (request.action) {
                case 'xp': xp(); break;
                case 'level': level(); break;
                case 'skills': showSkillsRequiredInfo(); break;
                case 'reminder': showSupportReminder({ preview: true }); break;
                case 'all':
                    xp();
                    level();
                    showSkillsRequiredInfo();
                    break;
                case 'opening': if (notices.has('preview-xp')) notices.get('preview-xp').replay(); else xp(); break;
                case 'glitch': (notices.get('preview-xp') || xp()).glitchAfterOpening(); break;
                default: respond({ ok: false }); return;
            }
            respond({ ok: true });
        }).catch(() => respond({ ok: false }));
        return true;
    });
}
