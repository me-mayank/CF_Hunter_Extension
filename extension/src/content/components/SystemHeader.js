import { systemTokens } from './sharedStyles.js';
import { systemActionStyles } from './systemControlStyles.js';

export class SystemHeader {
    constructor(title = 'SYSTEM', { onClose, onInfo } = {}) {
        this.element = document.createElement('div');
        this.element.style.width = '100%';
        this.element.setAttribute('data-system-drag-band', '');
        this.shadowRoot = this.element.attachShadow({ mode: 'open' });
        this.title = title;
        this.onClose = onClose;
        this.onInfo = onInfo;
        this.render();
    }

    render() {
        // Equal left/right tracks keep the title at the actual panel centre,
        // regardless of the number of visible actions on the right.
        const hasArchitect = !this.onClose;
        const sideWidth = hasArchitect ? (this.onInfo ? 196 : 164) : (this.onInfo ? 54 : 26);
        const compactSideWidth = this.onInfo ? 136 : 104;

        this.shadowRoot.innerHTML = `
            <style>
                ${systemTokens}
                :host {
                    display: block;
                    container-type: inline-size;
                    width: 100%;
                    padding-bottom: 8px;
                    border-bottom: var(--sys-border-inner) solid var(--sys-frame-secondary);
                    margin-bottom: 16px;
                    position: relative;
                    cursor: grab;
                    touch-action: none;
                    user-select: none;
                }

                .header-grid {
                    --header-side: ${sideWidth}px;
                    display: grid;
                    grid-template-columns: minmax(var(--header-side), 1fr) minmax(0, max-content) minmax(var(--header-side), 1fr);
                    align-items: center;
                    column-gap: 4px;
                    width: 100%;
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
                    font-size: 16px;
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
                    font-family: var(--sys-font-family);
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

                ${systemActionStyles}
                .actions { display:flex; align-items:center; justify-content:flex-end; gap:4px; min-width:0; }
                .actions [hidden] { display:none; }
                .info-btn { border:0; background:transparent; color:var(--sys-text-violet);
                    font:14px var(--sys-font-secondary); cursor:pointer; padding:0; width:28px; flex:0 0 28px; }
                .info-btn:hover, .info-btn:focus-visible { color:var(--sys-text); text-shadow:0 0 10px var(--sys-glow); }
                .actions button:focus-visible { outline:1px solid var(--sys-text-violet); outline-offset:2px; }

                /* The Architect is an explicit secondary action, not an
                   unlabeled icon. Reuse the exact SYSTEM button contour. */
                .architect-btn {
                    width:136px;
                    flex:0 0 136px;
                    min-height:30px;
                    padding:4px 8px;
                    font:400 11px/1.2 var(--sys-font-secondary);
                    letter-spacing:.45px;
                    color: var(--sys-text-violet);
                    white-space:nowrap;
                }
                .architect-btn .architect-short { display:none; }
                .architect-btn:hover, .architect-btn:focus-visible { color:var(--sys-text); }
                .architect-btn:hover::before, .architect-btn:focus-visible::before { background-color:#1EDBFF; }
                .architect-btn:hover::after, .architect-btn:focus-visible::after { box-shadow:inset 0 0 10px rgba(30,219,255,.18); }
                .actions .architect-btn:focus-visible { outline-color:#1EDBFF; }
                .architect-btn:hover > span, .architect-btn:focus-visible > span { animation:architect-text-glitch .18s steps(2,end); }
                @keyframes architect-text-glitch {
                    0%,100% { filter:none; }
                    33% { filter:drop-shadow(1px 0 rgba(255,60,100,.75)) drop-shadow(-1px 0 #1EDBFF); }
                    66% { filter:drop-shadow(-1px 0 rgba(255,60,100,.75)) drop-shadow(1px 0 #1EDBFF); }
                }
                @media(prefers-reduced-motion:reduce) {
                    .architect-btn:hover > span, .architect-btn:focus-visible > span { animation:none; }
                }

                /* Adapt to the width of the HUD itself, rather than the
                   browser viewport: equal tracks always centre the title. */
                @container (max-width:490px) {
                    .header-grid.has-architect { --header-side: ${compactSideWidth}px; }
                    .architect-btn { width:74px; flex-basis:74px; padding:4px 5px; }
                    .architect-btn .architect-full { display:none; }
                    .architect-btn .architect-short { display:inline; }
                    .controls { display:none; }
                    .title { letter-spacing:1px; }
                }
                @container (max-width:350px) {
                    .header-grid.has-architect {
                        grid-template-columns:minmax(0,1fr) max-content;
                        row-gap:6px;
                    }
                    .has-architect .title-container { grid-row:1; grid-column:1 / -1; }
                    .has-architect .header-markers { grid-row:2; grid-column:1; }
                    .has-architect .actions { grid-row:2; grid-column:2; }
                }
                @media(max-width:650px) { .controls { display:none; } .title { letter-spacing:1px; } }
            </style>

            <div class="header-grid${hasArchitect ? ' has-architect' : ''}">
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
            <button class="system-action architect-btn" type="button" title="From the Architect" aria-label="Open From the Architect" id="btn-architect">
                <span class="architect-full">FROM THE ARCHITECT</span><span class="architect-short" aria-hidden="true">ARCHITECT</span>
            </button>
            <button class="minimize-btn" title="Close window" aria-label="Close window" id="btn-minimize">×</button></div>
            </div>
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
            this.shadowRoot.getElementById('btn-architect').hidden = true;

            // Only the independent window closes; never minimize the main HUD.
            minimize.onclick = this.onClose;
        } else {
            minimize.onclick = () => document.dispatchEvent(new CustomEvent('hunter-system-minimize'));
        }
        this.grip = this.element;

        const architectButton = this.shadowRoot.getElementById('btn-architect');
        architectButton.onclick = event => {
            event?.stopPropagation();
            document.dispatchEvent(new CustomEvent('hunter-system-architect-note'));
        };
    }
}


