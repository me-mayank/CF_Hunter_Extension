import { systemTokens } from './sharedStyles.js';

export class SystemGlass {
    constructor({ compact = false } = {}) {
        this.compact = compact;
        this.element = document.createElement('div');
        this.shadowRoot = this.element.attachShadow({ mode: 'open' });
        this.render();
    }

    render() {
        this.shadowRoot.innerHTML = `
            <style>
                ${systemTokens}
                :host {
                    display: flex;
                    flex-direction: column;
                    background: var(--sys-glass-bg);
                    /* The shared glass must not blur other projections behind it. */
                    z-index: 1;
                    border: var(--sys-border-inner) solid var(--sys-glass-border);
                    box-shadow: inset 0 0 60px rgba(0, 0, 0, 0.5);

                    overflow: hidden;
                    min-height: 0;
                }

                .gradient-overlay {
                    position: absolute;
                    top: 0; left: 0; right: 0; bottom: 0;
                    background: linear-gradient(180deg, rgba(6,15,28,0.1) 0%, rgba(6,15,28,0.6) 100%);
                    pointer-events: none;
                    z-index: 1;
                }

                /* Subtle noise overlay */
                .noise {
                    position: absolute;
                    top: 0; left: 0; right: 0; bottom: 0;
                    opacity: 0.03;
                    pointer-events: none;
                    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E");
                }

                @keyframes glass-appear {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }

                .content-container {
                    position: relative;
                    z-index: 2;
                    width: 100%;
                    padding: ${this.compact ? '16px 18px' : '16px 24px'};
                    display: flex;
                    flex-direction: column;
                    overflow-y: ${this.compact ? 'hidden' : 'auto'};
                    box-sizing: border-box;
                    overflow-x: hidden;
                    transition: filter 0.2s;
                    min-height: 0;
                }

                /* Custom Scrollbar for holographic feel */
                .content-container::-webkit-scrollbar {
                    width: 4px;
                }
                .content-container::-webkit-scrollbar-track {
                    background: transparent;
                }
                .content-container::-webkit-scrollbar-thumb {
                    background: var(--sys-frame-primary);
                    border-radius: 2px;
                    box-shadow: 0 0 5px var(--sys-glow);
                }

                /* Glitch Effects */
                .glitch-scanline::after {
                    content: '';
                    position: absolute;
                    top: -10%; left: 0; right: 0; height: 10px;
                    background: rgba(157, 0, 255, 0.62);
                    box-shadow: 0 0 31px rgba(157, 0, 255, 1.0);
                    animation: scanline 0.8s linear;
                    pointer-events: none;
                    z-index: 100;
                }
                @keyframes scanline {
                    0% { top: -10%; opacity: 0; }
                    10% { opacity: 1; }
                    90% { opacity: 1; }
                    100% { top: 110%; opacity: 0; }
                }

                .glitch-rgb {
                    animation: rgb-split 0.15s cubic-bezier(.25, .46, .45, .94) 2 alternate both;
                }
                @keyframes rgb-split {
                    0% { text-shadow: none; transform: none; }
                    100% { 
                        text-shadow: -3.9px 0 red, 3.9px 0 cyan; 
                        transform: translate(-1.9px, 1.9px);
                    }
                }

                .glitch-flicker {
                    animation: flicker 0.2s steps(2, start) 3;
                }
                @keyframes flicker {
                    0% { opacity: 1; }
                    50% { opacity: 0.65; }
                    100% { opacity: 1; }
                }

                @media (prefers-reduced-motion: reduce) {
                    :host { animation: none; opacity: 1; }
                    .glitch-scanline::after, .glitch-rgb, .glitch-flicker {
                        animation: none;
                    }
                }

                .glitch-distortion {
                    filter: hue-rotate(140deg) contrast(175%) blur(1.5px);
                }
            </style>
            <div class="noise"></div>
            <div class="gradient-overlay"></div>
            <div class="content-container">
                <slot></slot>
            </div>
        `;

        this.startIdleGlitch();
    }

    startIdleGlitch() {
        const container = this.shadowRoot.querySelector('.content-container');
        const effects = ['glitch-scanline', 'glitch-rgb', 'glitch-flicker', 'glitch-distortion'];
        
        const triggerGlitch = () => {
            if (!this.element.isConnected) return;
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
                setTimeout(triggerGlitch, 10000);
                return;
            }
            const effect = effects[Math.floor(Math.random() * effects.length)];
            container.classList.add(effect);
            
            // Remove effect quickly
            setTimeout(() => {
                container.classList.remove(effect);
            }, effect === 'glitch-scanline' ? 800 : 150);

            // Schedule next glitch at exactly 10s
            setTimeout(triggerGlitch, 10000);
        };

        // Start first glitch
        setTimeout(triggerGlitch, 10000);
    }
}


