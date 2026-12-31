import { enableDragging, registerWindow, setWindowOpen, toggleMainWindow } from './floatingWindow.js';
import { saveHUDState, loadHUDState } from '../../storage/hudState.js';
import { rememberWorkspaceWindow } from '../../storage/workspaceState.js';
import { SystemFrame } from '../components/SystemFrame.js';
import { mountSystemNavigationSegment } from './systemNavigation.js';
import { createQuestAnalysisEntry } from './questAnalysisEntry.js';
export { alignSystemBadge } from './systemNavigation.js';

export function initHUD(pageType) {
    if (document.getElementById('hunter-system-hud-root')) {
        return; // Already initialized
    }

    const host = document.createElement('div');
    host.id = 'hunter-system-hud-root';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    
    // The analysis frame owns its drag effects; the navigation control owns
    // its own shared styling outside the frame.
    const styleTag = document.createElement('style');
    styleTag.textContent = `
        .glitch-active {
            animation: chromatic-glitch 0.2s linear infinite;
        }
        @keyframes chromatic-glitch {
            0% {
                transform: translate(0);
                filter: drop-shadow(2.5px 0 #ff6666) drop-shadow(-2.5px 0 #00ffff);
            }
            20% {
                transform: translate(-2.5px, 1.25px) skewX(2.5deg);
                filter: drop-shadow(-3.75px 0 #ff6666) drop-shadow(3.75px 0 #00ffff);
            }
            40% {
                transform: translate(2.5px, -1.25px) skewX(-2.5deg);
                filter: drop-shadow(3.75px 0 #ff6666) drop-shadow(-3.75px 0 #00ffff);
            }
            60% {
                transform: translate(-1.25px, 2.5px) skewX(1.25deg);
                filter: drop-shadow(-2.5px 0 #ff6666) drop-shadow(2.5px 0 #00ffff);
            }
            80% {
                transform: translate(1.25px, -2.5px) skewX(-1.25deg);
                filter: drop-shadow(2.5px 0 #ff6666) drop-shadow(-2.5px 0 #00ffff);
            }
            100% {
                transform: translate(0);
                filter: none;
            }
        }
    `;
    shadow.appendChild(styleTag);

    // Register the analysis segment in the shared SYSTEM navigation control.
    const onlineBadge = document.createElement('button');
    onlineBadge.type = 'button';
    onlineBadge.setAttribute('aria-label', 'Toggle SYSTEM window');
    onlineBadge.setAttribute('aria-expanded', 'false');
    onlineBadge.className = 'system-online-badge';
    const badgeText = document.createElement('span');
    badgeText.textContent = 'SYSTEM';
    onlineBadge.appendChild(badgeText);

    mountSystemNavigationSegment(onlineBadge);

    // Create System Frame container
    const frameComponent = new SystemFrame();
    const container = frameComponent.element;
    container.style.position = 'fixed';
    container.style.width = 'min(600px, calc(100vw - 24px))';
    container.classList.add('hunter-system-main-window');
    
    // Create content area
    const content = document.createElement('div');
    content.id = 'hunter-hud-content';
    content.style.position = 'relative';
    content.style.zIndex = '10';
    content.style.display = 'flex';
    content.style.flexDirection = 'column';
    content.style.width = '100%';
    frameComponent.appendChild(content);
    // Keep this module outside the analysis content that gets replaced when
    // navigating from loading to Hunter/Monster/Gate analysis.
    const questEntry = createQuestAnalysisEntry();
    frameComponent.appendChild(questEntry.element);

    const savedState = loadHUDState() || { collapsed: false, left: null, top: null };
    onlineBadge.onclick = event => {
        event.preventDefault();
        event.stopPropagation();
        toggleMainWindow(container);
    };
    document.addEventListener('hunter-system-minimize', () => setWindowOpen(container, false));

    // Apply saved position or place it relative to badge
    if ([savedState.left, savedState.top].every(value => /^-?\d+(?:\.\d+)?px$/.test(value || ''))) {
        container.style.left = savedState.left;
        container.style.top = savedState.top;
        container.style.bottom = 'auto';
        container.style.right = 'auto';
    } else {
        // Default positioning centered
        const defaultWidth = Math.min(600, innerWidth - 24);
        const defaultHeight = 600;
        container.style.top = Math.max(12, (window.innerHeight - defaultHeight) / 2) + 'px';
        container.style.left = Math.max(12, (window.innerWidth - defaultWidth) / 2) + 'px';
        container.style.bottom = 'auto';
        container.style.right = 'auto';
    }

    shadow.appendChild(container);
    rememberWorkspaceWindow({ id: 'main', kind: 'main' });
    registerWindow(container, {
        main: true,
        workspaceId: 'main',
        positioned: true,
        open: !savedState.collapsed,
        onVisibilityChange: visible => onlineBadge.setAttribute('aria-expanded', String(visible)),
        onOpenChange: open => {
            savedState.collapsed = !open;
            saveHUDState(savedState);
        }
    });

    // Delegate to the full SystemHeader band, including replacement headers.
    enableDragging(container, () => {
        triggerTempGlitch(content);
    }, () => {
        savedState.left = container.style.left;
        savedState.top = container.style.top;
        saveHUDState(savedState);
    });

    return { shadow, container, content, questEntry };
}

function triggerTempGlitch(contentElement) {
    if (!contentElement || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    contentElement.classList.add('glitch-active');
    setTimeout(() => {
        contentElement.classList.remove('glitch-active');
    }, 200);
}
