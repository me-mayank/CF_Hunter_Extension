import { systemTokens } from './sharedStyles.js';

export class SystemHeader {
    constructor(title = 'SYSTEM', { onClose, onInfo } = {}) {
        this.element = document.createElement('div');
        this.element.style.width = '100%';
        this.shadowRoot = this.element.attachShadow({ mode: 'open' });
        this.title = title;
        this.onClose = onClose;
        this.onInfo = onInfo;
        this.render();
    }

    render() {
        // Equal left/right tracks keep the title at the actual panel centre,
        // regardless of the number of visible actions on the right.
        const sideWidth = this.onClose ? (this.onInfo ? 54 : 26) : (this.onInfo ? 84 : 54);

        this.shadowRoot.innerHTML = `
            <style>
                ${systemTokens}
                :host {
                    --header-side: ${sideWidth}px;
                    display: grid;
                    grid-template-columns: minmax(var(--header-side), 1fr) minmax(0, max-content) minmax(var(--header-side), 1fr);
                    align-items: center;
                    column-gap: 4px;
                    width: 100%;
                    padding-bottom: 8px;
                    border-bottom: var(--sys-border-inner) solid var(--sys-frame-secondary);
                    margin-bottom: 16px;
                    position: relative;
                }

                .header-markers {
                    display: flex;
                    align-items: center;
                    gap: 5px;
                    min-width: 0;
                    overflow: hidden;
                }

                .title-container {
                    min-width: 0;
                    text-align: center;
                    justify-self: stretch;
                }

                .system-icon {
                    width: 12px;
                    height: 12px;
                    flex-shrink: 0;
                    background: var(--sys-frame-primary);
                    clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
                    box-shadow: 0 0 10px var(--sys-glow);
                }

                .title {
                    font-family: var(--sys-font-primary);
                    font-weight: 700;
                    font-size: 1rem;
                    overflow-wrap: anywhere;
                    color: var(--sys-text);
                    text-transform: uppercase;
                    letter-spacing: 2px;
                    text-shadow: 0 0 8px var(--sys-glow-subtle);
                }

                .controls {
                    display: ${this.onClose ? 'none' : 'flex'};
                    gap: 4px;
                    align-items: center;
                }

                .control-node {
                    width: 8px;
                    height: 4px;
                    background: var(--sys-frame-secondary);
                    transform: skew(-45deg);
                }

                .control-node.active {
                    background: var(--sys-glow);
                    box-shadow: 0 0 8px var(--sys-glow);
                }

                .minimize-btn {
                    color: var(--sys-text-violet);
                    background: none;
                    border: none;
                    font-family: monospace;
                    font-size: 24px;
                    cursor: pointer;
                    line-height: 1;
                    padding: 0;
                    width: 22px;
                    flex: 0 0 22px;
                    transition: color 0.2s, text-shadow 0.2s;
                    z-index: 1000;
                }

                .minimize-btn:hover, .minimize-btn:focus-visible {
                    color: var(--sys-text);
                    text-shadow: 0 0 10px var(--sys-glow);
                }

                .support-btn {
                    color: var(--sys-text-violet);
                    background: none;
                    border: none;
                    cursor: pointer;
                    padding: 0;
                    width: 26px;
                    flex: 0 0 26px;
                    transition: all 0.3s ease;
                    z-index: 1000;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .actions { display:flex; align-items:center; justify-content:flex-end; gap:4px; min-width:0; }
                .actions [hidden] { display:none; }
                .info-btn { border:0; background:transparent; color:var(--sys-text-violet);
                    font:14px var(--sys-font-secondary); cursor:pointer; padding:0; width:28px; flex:0 0 28px; }
                .info-btn:hover, .info-btn:focus-visible { color:var(--sys-text); text-shadow:0 0 10px var(--sys-glow); }
                .actions button:focus-visible { outline:1px solid var(--sys-text-violet); outline-offset:2px; }
                @media(max-width:650px) { .controls { display:none; } .title { letter-spacing:1px; } }
                .support-btn svg {
                    width: 20px;
                    height: 20px;
                    filter: drop-shadow(0 0 4px transparent);
                    transition: all 0.3s ease;
                }

                .support-btn:hover, .support-btn:focus-visible {
                    color: var(--sys-text);
                }

                .support-btn:hover svg {
                    filter: drop-shadow(0 0 8px var(--sys-glow));
                    transform: translateY(-2px);
                }
            </style>

            <div class="header-markers" aria-hidden="true">
                <div class="system-icon"></div>
                <div class="controls">
                    <div class="control-node active"></div>
                    <div class="control-node"></div>
                    <div class="control-node"></div>
                </div>
            </div>
            <div class="title-container">
                <div class="title"></div>
            </div>
            <div class="actions"><button class="info-btn" id="btn-info" type="button" aria-label="Open information window" title="Information">[i]</button>
            <button class="support-btn" type="button" title="Open extension popup" aria-label="Open extension popup" id="btn-support">
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 2L4 10l8 12 8-12-8-8z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M4 10h16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M12 2v20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
            </button>
            <button class="minimize-btn" title="Close window" aria-label="Close window" id="btn-minimize">×</button></div>
        `;

        this.shadowRoot.querySelector('.title').textContent = this.title;
        const info = this.shadowRoot.getElementById('btn-info');
        if (this.onInfo) info.onclick = this.onInfo;
        else info.hidden = true;
        const minimize = this.shadowRoot.getElementById('btn-minimize');
        if (this.onClose) {
            minimize.textContent = '×';
            minimize.title = 'Close';
            minimize.setAttribute('aria-label', 'Close window');
            this.shadowRoot.getElementById('btn-support').hidden = true;
            this.shadowRoot.getElementById('btn-support').style.display = 'none';

            // Only the independent window closes; never minimize the main HUD.
            minimize.onclick = this.onClose;
        } else {
            minimize.onclick = () => document.dispatchEvent(new CustomEvent('hunter-system-minimize'));
        }
        this.grip = this.shadowRoot.querySelector('.title-container');

        const popupButton = this.shadowRoot.getElementById('btn-support');
        popupButton.onclick = async () => {
            if (popupButton.disabled) return;
            popupButton.disabled = true;
            popupButton.title = 'Open extension popup';
            try {
                const result = await chrome.runtime.sendMessage({ type: 'OPEN_POPUP' });
                if (!result?.ok) throw new Error('Popup unavailable');
            } catch (error) {
                popupButton.title = 'Popup unavailable — use the extension icon in the toolbar';
                console.warn('Hunter System: could not open extension popup', error);
            } finally {
                popupButton.disabled = false;
            }
        };
    }
}


