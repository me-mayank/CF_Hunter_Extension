import { translateRank, formatNumber } from '../../shared/terminology.js';
import { bringForward, enableDragging, registerWindow, unregisterWindow, setWindowOpen, isWindowVisible, replayWindow, restoreWorkspace, isWorkspaceHidden } from './floatingWindow.js';
import { SystemFrame } from '../components/SystemFrame.js';
import { SystemHeader } from '../components/SystemHeader.js';
import { systemTokens, typography, ensureSystemFont } from '../components/sharedStyles.js';
import { scrapeLoggedInHandle } from '../scrapers/profileScraper.js';
import { scrapeProblem } from '../scrapers/problemScraper.js';
import { getBackendMode, CF_VERDICT_MAPPING } from '../../shared/constants.js';
import { getInfoDefinition, getInfoId } from './infoCatalog.js';
import { isReminderPage, isReminderProblemRoute, SUPPORT_URL, REVIEW_URL } from '../../shared/reminderPolicy.js';
import { workspaceRecords, rememberWorkspaceWindow, forgetWorkspaceWindow, rememberDismissedSubmission, wasSubmissionDismissed } from '../../storage/workspaceState.js';

const notices = new Map();
// Acknowledgement also survives a reload; a different correction key can still open.
const dismissedSubmissions = new Set();
const infoWindows = new Map();
let nextNoticeId = 0;
let reminderWindow = null;

function makeWindow({ title, onClosed, info = false, wide = false, workspaceId, footerLabel = 'ACKNOWLEDGE' }) {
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
        <div class="window-footer"><button class="acknowledge system-action" type="button">${footerLabel}</button></div>`;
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
