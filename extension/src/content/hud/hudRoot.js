import { enableDragging, registerWindow, setWindowOpen, toggleMainWindow } from './floatingWindow.js';
import { saveHUDState, loadHUDState } from '../../storage/hudState.js';
import { rememberWorkspaceWindow } from '../../storage/workspaceState.js';
import { SystemFrame } from '../components/SystemFrame.js';
import { ensureSystemFont, SYSTEM_FONT_STACK } from '../components/sharedStyles.js';

// Codeforces themes, extensions and font scaling change the menu baseline.
// Align only this badge, without rewriting the host menu's layout.
export function alignSystemBadge(badge, reference) {
    badge.style.top = '0px';
    if (!reference) return;
    const buttonRect = badge.getBoundingClientRect();
    const nativeRect = reference.getBoundingClientRect();
    if (!buttonRect.height || !nativeRect.height) return;
    const offset = nativeRect.top + nativeRect.height / 2 - buttonRect.top - buttonRect.height / 2;
    // Do not pull the button into a different row if a narrow menu wraps.
    if (Math.abs(offset) < Math.max(buttonRect.height, nativeRect.height)) {
        badge.style.top = offset + 'px';
    }
}

export function initHUD(pageType) {
    if (document.getElementById('hunter-system-hud-root')) {
        return; // Already initialized
    }

    const host = document.createElement('div');
    host.id = 'hunter-system-hud-root';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    
    // Inject global styles inside shadow root if needed, but components handle their own styles
    const styleTag = document.createElement('style');
    ensureSystemFont();
    styleTag.textContent = `
        .system-online-badge {
            position: relative;
            z-index: 2147483000;
            background: rgba(0, 153, 255, 0.1);
            border: 1px solid rgba(0, 153, 255, 0.5);
            border-left: 4px solid #0099ff;
            color: #0099ff;
            font-family: ${SYSTEM_FONT_STACK};
            font-size: 13px;
            cursor: pointer;
            border-radius: 0;
            font-weight: bold;
            height: 26px;
            padding: 0 12px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 10px rgba(0, 153, 255, 0.15), inset 0 0 8px rgba(0, 153, 255, 0.1);
            transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
            margin: 0;
            line-height: normal;
            box-sizing: border-box;
            vertical-align: middle;
            appearance: none;
            text-decoration: none;
        }
        
        .system-online-badge:hover {
            background: rgba(0, 153, 255, 0.15);
            border-color: #0099ff;
            box-shadow: 0 0 15px rgba(0, 153, 255, 0.25), inset 0 0 12px rgba(0, 153, 255, 0.2);
        }
        
        .system-online-badge > span {
            position: relative;
            z-index: 2;
            letter-spacing: 2px;
            text-shadow: 0 0 4px rgba(0, 153, 255, 0.4);
            animation: periodic-text-glitch 3s infinite;
        }

        .system-online-badge:hover > span {
            animation: none;
        }

        .hunter-system-nav-item {
            display: inline-flex;
            align-items: center;
            vertical-align: middle;
            line-height: normal;
        }

        @keyframes periodic-text-glitch {
            0%, 93%, 100% { filter: none; }
            94% { filter: drop-shadow(3px 0 rgba(255, 0, 60, 0.8)) drop-shadow(-3px 0 rgba(0, 255, 255, 0.8)); }
            96% { filter: drop-shadow(-3px 0 rgba(255, 0, 60, 0.8)) drop-shadow(3px 0 rgba(0, 255, 255, 0.8)); }
            98% { filter: drop-shadow(2px 0 rgba(255, 0, 60, 0.6)) drop-shadow(-2px 0 rgba(0, 255, 255, 0.6)); }
        }

        .drag-handle {
            position: absolute;
            top: 0; left: 0; right: 0; height: 30px;
            cursor: grab;
            z-index: 100;
        }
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
    // We need to inject styles into document head so the nav bar badge gets them
    const globalStyleTag = document.createElement('style');
    globalStyleTag.textContent = styleTag.textContent;
    document.head.appendChild(globalStyleTag);

    shadow.appendChild(styleTag);

    // Create the separate Online Badge
    const onlineBadge = document.createElement('button');
    onlineBadge.type = 'button';
    onlineBadge.setAttribute('aria-label', 'Toggle SYSTEM window');
    onlineBadge.setAttribute('aria-expanded', 'false');
    onlineBadge.className = 'system-online-badge';
    const badgeText = document.createElement('span');
    badgeText.textContent = 'SYSTEM';
    onlineBadge.appendChild(badgeText);

    // Inject into CF Nav Bar
    const navBar = document.querySelector('.menu-list.main-menu-list');
    if (navBar) {
        const li = document.createElement('li');
        li.className = 'hunter-system-nav-item';
        li.appendChild(onlineBadge);
        navBar.appendChild(li);
        const reference = navBar.querySelector('li > a');
        const align = () => alignSystemBadge(onlineBadge, reference);
        align();
        window.addEventListener('resize', align);
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(align);
            observer.observe(navBar);
            observer.observe(onlineBadge);
            if (reference) observer.observe(reference);
        }
        document.fonts?.ready.then(align);
    } else {
        // Fallback if nav bar not found
        onlineBadge.style.position = 'fixed';
        onlineBadge.style.bottom = '20px';
        onlineBadge.style.right = '20px';
        onlineBadge.style.zIndex = '2147483000';
        document.body.appendChild(onlineBadge);
    }

    // Create System Frame container
    const frameComponent = new SystemFrame();
    const container = frameComponent.element;
    container.style.position = 'fixed';
    container.style.width = 'min(600px, calc(100vw - 24px))';
    container.classList.add('hunter-system-main-window');
    
    // Create drag handle overlay on the shadow root directly so it sits on top of everything
    const dragHandle = document.createElement('div');
    dragHandle.className = 'drag-handle';
    dragHandle.style.position = 'absolute';
    dragHandle.style.top = '0';
    dragHandle.style.left = '0';
    dragHandle.style.right = '90px';
    dragHandle.style.height = '40px';
    dragHandle.style.cursor = 'grab';
    dragHandle.style.zIndex = '999';
    frameComponent.shadowRoot.appendChild(dragHandle);

    // Create content area
    const content = document.createElement('div');
    content.id = 'hunter-hud-content';
    content.style.position = 'relative';
    content.style.zIndex = '10';
    content.style.display = 'flex';
    content.style.flexDirection = 'column';
    content.style.width = '100%';
    frameComponent.appendChild(content);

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

    // Make draggable via the overlay handle
    enableDragging(container, dragHandle, () => {
        triggerTempGlitch(content);
    }, () => {
        savedState.left = container.style.left;
        savedState.top = container.style.top;
        saveHUDState(savedState);
    });

    return { shadow, container, content };
}

function triggerTempGlitch(contentElement) {
    if (!contentElement || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    contentElement.classList.add('glitch-active');
    setTimeout(() => {
        contentElement.classList.remove('glitch-active');
    }, 200);
}
