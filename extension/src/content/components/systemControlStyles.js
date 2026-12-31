// Shared controls for the SYSTEM projections and the hunter profile HUD.
// Colours are inherited from the existing SYSTEM tokens, so a cyan variant
// can use the very same transparent chamfered outline without a second shape.
export const systemActionStyles = `
            /* A hollow SYSTEM frame: the actual glass remains visible through
               the action. The even-odd contour cuts out the entire interior. */
            .system-action {
                appearance:none; position:relative; isolation:isolate;
                display:flex; align-items:center; justify-content:center; box-sizing:border-box;
                width:100%; min-height:40px; padding:8px 14px;
                background:transparent; border:0; border-radius:0;
                color:var(--sys-text);
                /* Match the HUD action/label font instead of the title font. */
                font:400 14px/1.4 var(--sys-font-secondary); letter-spacing:.65px;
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
                clip-path:polygon(evenodd,
                    8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px),
                    calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px, 8px 0,
                    8.5px 1px, 1px 8.5px, 1px calc(100% - 8.5px), 8.5px calc(100% - 1px),
                    calc(100% - 8.5px) calc(100% - 1px), calc(100% - 1px) calc(100% - 8.5px),
                    calc(100% - 1px) 8.5px, calc(100% - 8.5px) 1px, 8.5px 1px);
            }
            @supports not (clip-path: polygon(evenodd, 0 0, 100% 0, 100% 100%)) {
                .system-action::before { background:transparent !important; border:1px solid var(--sys-glass-border); }
                .system-action:hover::before, .system-action:focus-visible::before { border-color:var(--sys-text); }
            }
            .system-action::after {
                inset:1px; z-index:-1;
                background-color:transparent;
                clip-path:polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px),
                    calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px);
                box-shadow:none;
            }
            .system-action:hover::before, .system-action:focus-visible::before {
                background-color:var(--sys-text);
            }
            .system-action:hover::after, .system-action:focus-visible::after {
                box-shadow:inset 0 0 10px var(--sys-glow-subtle);
            }
            .system-action:active::after {
                box-shadow:inset 0 0 14px var(--sys-glow-subtle);
            }
            .system-action:focus-visible {
                outline:1px solid var(--sys-text); outline-offset:3px;
            }
            @media(prefers-reduced-motion:reduce) {
                .system-action::before, .system-action::after { transition:none; }
            }
`;

// Animate just the text, not the button's frame or hit area. Every launcher
// uses the same timing and keyframes even on pages with no main HUD.
export function launcherGlitchStyles(selector) {
    return `
        ${selector} > span {
            position: relative;
            z-index: 2;
            animation: periodic-text-glitch 3s infinite;
        }
        ${selector}:hover > span, ${selector}:focus-visible > span {
            animation: none;
        }
        @keyframes periodic-text-glitch {
            0%, 93%, 100% { filter: none; }
            94% { filter: drop-shadow(3px 0 rgba(255, 0, 60, 0.8)) drop-shadow(-3px 0 rgba(0, 255, 255, 0.8)); }
            96% { filter: drop-shadow(-3px 0 rgba(255, 0, 60, 0.8)) drop-shadow(3px 0 rgba(0, 255, 255, 0.8)); }
            98% { filter: drop-shadow(2px 0 rgba(255, 0, 60, 0.6)) drop-shadow(-2px 0 rgba(0, 255, 255, 0.6)); }
        }
        @media(prefers-reduced-motion:reduce) {
            ${selector} > span { animation:none; }
        }
    `;
}
