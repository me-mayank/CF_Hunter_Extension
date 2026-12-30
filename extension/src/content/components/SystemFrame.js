import { systemTokens } from './sharedStyles.js';
import { SystemGlass } from './SystemGlass.js';

export class SystemFrame {
    constructor() {
        this.element = document.createElement('div');
        this.shadowRoot = this.element.attachShadow({ mode: 'open' });
        this.render();
    }

    render() {
        this.shadowRoot.innerHTML = `
            <style>
                ${systemTokens}
                :host {
                    display: block;
                    position: relative;
                    width: 100%;
                    max-width: 600px;
                    max-height: 90vh;
                    font-family: var(--sys-font-primary);
                    color: var(--sys-text);
                    z-index: 9999;

                }

                @keyframes travel-glow {
                    0% { stroke-dashoffset: 115; }
                    100% { stroke-dashoffset: -15; }
                }

                .frame-wrapper {
                    position: relative;
                    width: 100%;
                    display: flex;
                    flex-direction: column;
                    min-height: 0;
                    max-height: calc(100dvh - 24px);
                }
                #glass-container {
                    display: flex;
                    flex-direction: column;
                    min-height: 0;
                }

                /* Construct Layers */
                .top-construct, .bottom-construct {
                    position: absolute;
                    left: 0;
                    width: 100%;
                    height: 24px;
                    z-index: 10;
                    pointer-events: none;
                }
                .top-construct { top: -6px; }
                .bottom-construct { bottom: -6px; transform: scaleY(-1); }

                .side-module-left, .side-module-right {
                    position: absolute;
                    top: 10px;
                    bottom: 10px;
                    width: 12px;
                    z-index: 9;
                    pointer-events: none;
                }
                .side-module-left { left: -4px; }
                .side-module-right { right: -4px; transform: scaleX(-1); }

                .corner-tl, .corner-tr, .corner-bl, .corner-br {
                    position: absolute;
                    width: 32px;
                    height: 32px;
                    z-index: 11;
                    pointer-events: none;
                }
                .corner-tl { top: -8px; left: -8px; }
                .corner-tr { top: -8px; right: -8px; transform: scaleX(-1); }
                .corner-bl { bottom: -8px; left: -8px; transform: scaleY(-1); }
                .corner-br { bottom: -8px; right: -8px; transform: scale(-1, -1); }

                /* SVG Styles */
                svg {
                    width: 100%;
                    height: 100%;
                    overflow: visible;
                }
                .p-line {
                    stroke: var(--sys-outer-frame);
                    stroke-width: var(--sys-border-primary);
                    fill: none;
                }
                .s-line {
                    stroke: var(--sys-outer-frame-sec);
                    stroke-width: var(--sys-border-secondary);
                    fill: none;
                }
                .fill-primary {
                    fill: var(--sys-outer-frame);
                }
                .travel-line {
                    stroke: #1EDBFF;
                    stroke-width: 2.5px;
                    fill: none;
                    filter: drop-shadow(0 0 8px #1EDBFF) drop-shadow(0 0 16px #1EDBFF);
                    stroke-dasharray: 15 100;
                    stroke-dashoffset: 115;
                    animation-name: travel-glow;
                    animation-timing-function: ease-in-out;
                    animation-iteration-count: infinite;
                    animation-direction: alternate;
                }

                /* Shared projection construction layers. */
                .energy-point, .projection-rift, .projection-grid {
                    position: absolute;
                    pointer-events: none;
                    opacity: 0;
                    z-index: 20;
                }
                .energy-point {
                    width: 10px; height: 10px; top: calc(50% - 5px); left: calc(50% - 5px);
                    background: #fff; border-radius: 50%;
                    box-shadow: 0 0 12px 5px #C466FF, 0 0 32px 9px #1EDBFF;
                }
                .projection-rift {
                    height: 2px; top: calc(50% - 1px); left: 0; width: 100%;
                    background: #e5c7ff; box-shadow: 0 0 12px 3px #C466FF;
                }
                .projection-grid {
                    inset: 0;
                    background-image:
                        linear-gradient(rgba(196,102,255,.38) 1px, transparent 1px),
                        linear-gradient(90deg, rgba(196,102,255,.38) 1px, transparent 1px);
                    background-size: 20px 20px;
                    background-position: center;
                }
                :host(.projection-opening) .energy-point { animation: energy-ignite 1.45s linear both; }
                :host(.projection-opening) .projection-rift { animation: rift-open 1.45s linear both; }
                :host(.projection-opening) .projection-grid { animation: grid-build 1.45s linear both; }
                :host(.projection-opening) .content-slot { animation: content-resolve 1.45s linear both; }
                :host(.projection-opening) .top-construct { animation: rail-top 1.45s linear both; }
                :host(.projection-opening) .bottom-construct { animation: rail-bottom 1.45s linear both; }
                :host(.projection-closing) .projection-rift { animation: rift-close 1.1s linear both; }
                :host(.projection-closing) .content-slot { animation: content-collapse 1.1s linear both; }
                @keyframes energy-ignite {
                    0% { opacity: 0; transform: scale(.2); }
                    12% { opacity: 1; transform: scale(1); }
                    23% { opacity: 0; transform: scale(.55); }
                    100% { opacity: 0; }
                }
                @keyframes rift-open {
                    0%, 10% { opacity: 0; transform: scaleX(.02); }
                    15% { opacity: 1; transform: scaleX(.04); }
                    32% { opacity: 1; transform: scaleX(1); }
                    58%, 100% { opacity: 0; }
                }
                @keyframes rail-top {
                    0%, 32% { top: calc(50% - 12px); }
                    58%, 100% { top: -6px; }
                }
                @keyframes rail-bottom {
                    0%, 32% { bottom: calc(50% - 12px); }
                    58%, 100% { bottom: -6px; }
                }
                @keyframes grid-build {
                    0%, 36% { opacity: 0; transform: scaleY(.03); }
                    58% { opacity: .72; transform: scaleY(1); }
                    75% { opacity: .3; }
                    100% { opacity: 0; }
                }
                @keyframes content-resolve {
                    0%, 64% { opacity: 0; }
                    72% { opacity: .65; transform: translate(-2px, 1px); filter: drop-shadow(3px 0 #ff6666) drop-shadow(-3px 0 #1EDBFF); }
                    81% { opacity: .9; transform: translate(2px,-1px); filter: drop-shadow(-3px 0 #ff6666) drop-shadow(3px 0 #1EDBFF); }
                    89% { opacity: .75; transform: translate(-1px,0); }
                    100% { opacity: 1; transform: none; filter: none; }
                }
                @keyframes rift-close {
                    0%, 25% { opacity: 0; }
                    54%, 84% { opacity: 1; transform: scaleX(1); }
                    100% { opacity: 0; transform: scaleX(.02); }
                }
                @keyframes content-collapse {
                    0% { opacity: 1; }
                    45%, 100% { opacity: 0; }
                }
                @media (prefers-reduced-motion: reduce) {
                    .travel-line { animation: none; }
                }
            </style>

            <div class="frame-wrapper">
                <!-- Frame Constructs -->
                <div class="top-construct">
                    <svg preserveAspectRatio="none" viewBox="0 0 600 24">
                        <path class="s-line" d="M 40 16 L 560 16" />
                        <path class="p-line" d="M 20 12 L 80 12 L 90 6 L 510 6 L 520 12 L 580 12" />
                        <path class="travel-line" pathLength="100" d="M 20 12 L 80 12 L 90 6 L 510 6 L 520 12 L 580 12" style="animation-duration: 4.2s; animation-delay: 0s;" />
                        <rect class="fill-primary" x="250" y="4" width="100" height="2" />
                    </svg>
                </div>
                
                <div class="bottom-construct">
                    <svg preserveAspectRatio="none" viewBox="0 0 600 24">
                        <path class="s-line" d="M 40 16 L 560 16" />
                        <path class="p-line" d="M 20 12 L 80 12 L 90 6 L 510 6 L 520 12 L 580 12" />
                        <path class="travel-line" pathLength="100" d="M 20 12 L 80 12 L 90 6 L 510 6 L 520 12 L 580 12" style="animation-duration: 3.8s; animation-delay: 0.5s;" />
                    </svg>
                </div>

                <div class="side-module-left">
                    <svg preserveAspectRatio="none" viewBox="0 0 12 400">
                        <path class="s-line" d="M 10 60 L 10 340" />
                        <path class="p-line" d="M 6 40 L 6 360" />
                        <path class="travel-line" pathLength="100" d="M 6 40 L 6 360" style="animation-duration: 2.7s; animation-delay: 1.1s;" />
                        <rect class="fill-primary" x="4" y="180" width="4" height="40" />
                    </svg>
                </div>
                
                <div class="side-module-right">
                    <svg preserveAspectRatio="none" viewBox="0 0 12 400">
                        <path class="s-line" d="M 10 60 L 10 340" />
                        <path class="p-line" d="M 6 40 L 6 360" />
                        <path class="travel-line" pathLength="100" d="M 6 40 L 6 360" style="animation-duration: 3.1s; animation-delay: 0.2s;" />
                        <rect class="fill-primary" x="4" y="180" width="4" height="40" />
                    </svg>
                </div>

                <!-- Corners -->
                <div class="corner-tl">
                    <svg viewBox="0 0 32 32">
                        <path class="s-line" d="M 4 32 L 4 10 L 10 4 L 32 4" />
                        <path class="p-line" d="M 0 32 L 0 8 L 8 0 L 32 0" />
                        <path class="travel-line" pathLength="100" d="M 0 32 L 0 8 L 8 0 L 32 0" style="animation-duration: 1.8s; animation-delay: 0.8s;" />
                        <polygon class="fill-primary" points="0,8 8,0 12,0 0,12" />
                    </svg>
                </div>
                <div class="corner-tr">
                    <svg viewBox="0 0 32 32">
                        <path class="s-line" d="M 4 32 L 4 10 L 10 4 L 32 4" />
                        <path class="p-line" d="M 0 32 L 0 8 L 8 0 L 32 0" />
                        <path class="travel-line" pathLength="100" d="M 0 32 L 0 8 L 8 0 L 32 0" style="animation-duration: 2.1s; animation-delay: 0.3s;" />
                        <polygon class="fill-primary" points="0,8 8,0 12,0 0,12" />
                    </svg>
                </div>
                <div class="corner-bl">
                    <svg viewBox="0 0 32 32">
                        <path class="s-line" d="M 4 32 L 4 10 L 10 4 L 32 4" />
                        <path class="p-line" d="M 0 32 L 0 8 L 8 0 L 32 0" />
                        <path class="travel-line" pathLength="100" d="M 0 32 L 0 8 L 8 0 L 32 0" style="animation-duration: 1.9s; animation-delay: 1.5s;" />
                        <polygon class="fill-primary" points="0,8 8,0 12,0 0,12" />
                    </svg>
                </div>
                <div class="corner-br">
                    <svg viewBox="0 0 32 32">
                        <path class="s-line" d="M 4 32 L 4 10 L 10 4 L 32 4" />
                        <path class="p-line" d="M 0 32 L 0 8 L 8 0 L 32 0" />
                        <path class="travel-line" pathLength="100" d="M 0 32 L 0 8 L 8 0 L 32 0" style="animation-duration: 2.3s; animation-delay: 0.6s;" />
                        <polygon class="fill-primary" points="0,8 8,0 12,0 0,12" />
                    </svg>
                </div>

                <div id="glass-container"></div>
                <div class="projection-grid"></div>
                <div class="projection-rift"></div>
                <div class="energy-point"></div>
            </div>
        `;
        
        const glass = new SystemGlass();
        this.shadowRoot.getElementById('glass-container').appendChild(glass.element);
        
        // Expose a slot-like container for light DOM components
        this.contentContainer = document.createElement('div');
        this.contentContainer.style.position = 'relative';
        this.contentContainer.style.zIndex = '3';
        this.contentContainer.style.display = 'flex';
        this.contentContainer.style.flexDirection = 'column';
        this.contentContainer.style.minHeight = '0';
        this.contentContainer.style.width = '100%';
        this.contentContainer.style.overflowY = 'auto';
        this.contentContainer.style.overflowX = 'hidden';
        this.contentContainer.style.paddingBottom = '32px';
        this.contentContainer.className = 'content-slot';
        glass.element.appendChild(this.contentContainer);
    }

    appendChild(child) {
        this.contentContainer.appendChild(child);
    }
}
