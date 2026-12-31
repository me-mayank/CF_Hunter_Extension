import { systemTokens } from '../components/sharedStyles.js';
import { systemActionStyles } from '../components/systemControlStyles.js';

// Match actual problemset/contest identities, not titles or a Gym problem
// with the same index. Both Codeforces practice URL forms are supported.
export function questObjectiveForUrl(problems, url) {
    try {
        const location = new URL(url);
        if (location.hostname !== 'codeforces.com') return null;
        const match = location.pathname.match(/^\/(?:problemset\/problem\/(\d+)\/|contest\/(\d+)\/problem\/)([A-Z][A-Z0-9]{0,15})\/?$/i);
        if (!match) return null;
        const contestId = Number(match[1] || match[2]);
        const index = match[3].toUpperCase();
        return problems.find(problem => problem.contestId === contestId && problem.index === index) || null;
    } catch { return null; }
}

const node = (tag, className, text) => {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
};

// The module is a sibling of the replaceable analysis content. It persists
// through loading/error/profile/threat/gate renders and never fetches data.
export function createQuestAnalysisEntry() {
    const element = document.createElement('div');
    element.id = 'hunter-analysis-quest-entry';
    element.hidden = true;
    const shadow = element.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
        ${systemTokens}
        ${systemActionStyles}
        :host { display:block; flex-shrink:0; min-width:0; }
        :host([hidden]), [hidden] { display:none !important; }
        .module {
            border-top:1px solid var(--sys-frame-secondary); margin-top:16px; padding-top:12px;
            color:var(--sys-text); font:14px/1.4 var(--sys-font-secondary);
        }
        .module-row {
            display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;
        }
        .module-title { font-size:14px; letter-spacing:1px; }
        .module-actions { display:flex; align-items:center; gap:12px; margin-left:auto; }
        .module-progress { color:var(--sys-text-violet); white-space:nowrap; font-size:14px; }
        .module-progress[data-complete="true"] { color:var(--sys-color-level); }
        .module-actions .system-action {
            min-height:32px; width:96px; padding:5px 10px; font-size:12px; letter-spacing:1px;
        }
        .objective {
            display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px 8px;
            padding:8px 10px; margin-bottom:10px; border-left:2px solid var(--sys-glow);
            background:var(--sys-glow-subtle); color:var(--sys-text-violet);
            font-size:13px; letter-spacing:.45px;
        }
        .objective[data-complete="true"] { color:var(--sys-color-level); border-left-color:var(--sys-color-level); }
        .objective-status { color:var(--sys-text-label); white-space:nowrap; }
        .objective[data-complete="true"] .objective-status { color:var(--sys-color-level); }
    `;
    shadow.appendChild(style);

    const module = node('div', 'module');
    const objective = node('div', 'objective');
    objective.hidden = true;
    objective.appendChild(node('span', 'objective-title', '◆ DAILY QUEST OBJECTIVE'));
    const objectiveStatus = node('span', 'objective-status');
    objective.appendChild(objectiveStatus);
    module.appendChild(objective);

    const row = node('div', 'module-row');
    row.appendChild(node('span', 'module-title', 'DAILY QUEST'));
    const actions = node('div', 'module-actions');
    const progress = node('span', 'module-progress', '—');
    progress.setAttribute('aria-live', 'polite');
    actions.appendChild(progress);
    const button = node('button', 'system-action', 'OPEN');
    button.type = 'button';
    button.setAttribute('aria-label', 'Open daily quest window');
    button.setAttribute('aria-expanded', 'false');
    actions.appendChild(button);
    row.appendChild(actions);
    module.appendChild(row);
    shadow.appendChild(module);

    return {
        element,
        bind(toggle) {
            button.onclick = toggle;
            element.hidden = false;
        },
        update({ done, total, objective: target }) {
            const label = total ? '[' + done + '/' + total + ']' : '—';
            if (progress.textContent !== label) progress.textContent = label;
            progress.setAttribute('data-complete', String(total > 0 && done === total));
            objective.hidden = !target;
            const cleared = Boolean(target?.completedAt);
            objective.setAttribute('data-complete', String(cleared));
            objectiveStatus.textContent = target ? (cleared ? 'CLEARED · [1/1]' : 'INCOMPLETE · [0/1]') : '';
        },
        setVisible(visible) {
            button.textContent = visible ? 'CLOSE' : 'OPEN';
            button.setAttribute('aria-label', (visible ? 'Close' : 'Open') + ' daily quest window');
            button.setAttribute('aria-expanded', String(visible));
        }
    };
}
