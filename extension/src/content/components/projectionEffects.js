import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS, projectionKeyframes } from '../hud/projectionMotion.js';

// One tiny energy point and a luminous line outside the surface mask.
// No particles, rings, large bloom, sweeping flashes or screen shake.
export const lineEffect = '<div class="projection-seed" aria-hidden="true"></div><div class="projection-line" aria-hidden="true"></div>';

export const projectionStyles = `
    .projection-stage { position:relative; display:block; width:100%; min-height:0; }
    .projection-seed {
        position:absolute; top:50%; left:50%; width:8px; height:8px;
        margin:-4px 0 0 -4px; z-index:31; opacity:0;
        pointer-events:none;
    }
    /* A rotated square has four equal sides. Keep rotation on the inner
       shape so the parent can scale through both animation sequences. */
    .projection-seed::before {
        content:''; position:absolute; inset:0; transform:rotate(45deg);
        background:#eee5ff;
        box-shadow:0 0 5px var(--sys-glow), 0 0 10px var(--sys-glow-subtle);
    }
    .projection-line {
        position:absolute; top:calc(50% - .5px); left:0; right:0; height:1px;
        z-index:30; opacity:0; pointer-events:none; transform-origin:center;
        background:linear-gradient(90deg, var(--sys-glow), #eee5ff, var(--sys-glow));
        box-shadow:0 0 5px var(--sys-glow);
    }

    /* Resting windows are always unmasked. Opening uses no forwards fill,
       so even a delayed JavaScript timer cannot keep its surface clipped. */
    [data-projection-surface] { opacity:1; clip-path:none; }
    :host(.projection-opening) [data-projection-surface] {
        animation:surface-reveal ${PROJECTION_OPEN_MS}ms linear backwards;
    }
    :host(.projection-closing) [data-projection-surface] {
        animation:surface-dismiss ${PROJECTION_CLOSE_MS}ms linear both;
    }
    ${projectionKeyframes(true)}
    ${projectionKeyframes(false)}

    :host(.projection-opening) .projection-seed {
        animation:seed-reveal ${PROJECTION_OPEN_MS}ms backwards;
    }
    :host(.projection-closing) .projection-seed {
        animation:seed-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }
    :host(.projection-opening) .projection-line {
        animation:line-reveal ${PROJECTION_OPEN_MS}ms backwards;
    }
    :host(.projection-closing) .projection-line {
        animation:line-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }
    :host(.projection-opening) .content-slot {
        animation:content-reveal ${PROJECTION_OPEN_MS}ms backwards;
    }
    :host(.projection-closing) .content-slot {
        animation:content-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }

    /* The existing frame rails follow the moving mask rather than flying
       outward as separate pieces. */
    :host(.projection-opening) .top-construct {
        animation:top-reveal ${PROJECTION_OPEN_MS}ms backwards;
    }
    :host(.projection-opening) .bottom-construct {
        animation:bottom-reveal ${PROJECTION_OPEN_MS}ms backwards;
    }
    :host(.projection-closing) .top-construct {
        animation:top-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }
    :host(.projection-closing) .bottom-construct {
        animation:bottom-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }

    /* Briefly let the point register before it becomes a horizontal line. */
    @keyframes seed-reveal {
        0% { opacity:0; transform:scale(.35); }
        14% { opacity:.95; transform:scale(1); }
        24%,100% { opacity:0; transform:scale(.4); }
    }
    @keyframes seed-dismiss {
        0%,75% { opacity:0; transform:scale(.4); }
        86% { opacity:.9; transform:scale(1); }
        100% { opacity:0; transform:scale(.3); }
    }
    @keyframes line-reveal {
        0%,12% { opacity:0; transform:scaleX(.012); }
        16% { opacity:.85; animation-timing-function:cubic-bezier(.24,.7,.34,1); }
        30% { opacity:.95; transform:scaleX(1); }
        36% { opacity:.9; transform:scaleX(1); }
        59%,100% { opacity:0; transform:scaleX(1); }
    }
    @keyframes line-dismiss {
        0%,40% { opacity:0; transform:scaleX(1); }
        58%,66% { opacity:.9; transform:scaleX(1); animation-timing-function:ease-in; }
        85%,100% { opacity:0; transform:scaleX(.012); }
    }
    @keyframes content-reveal {
        0%,54% { opacity:0; }
        94%,100% { opacity:1; }
    }
    @keyframes content-dismiss {
        0% { opacity:1; }
        26%,100% { opacity:0; }
    }
    @keyframes top-reveal {
        0%,30% { top:calc(50% - 12px); animation-timing-function:cubic-bezier(.18,.85,.32,1); }
        80%,100% { top:-6px; }
    }
    @keyframes bottom-reveal {
        0%,30% { bottom:calc(50% - 12px); animation-timing-function:cubic-bezier(.18,.85,.32,1); }
        80%,100% { bottom:-6px; }
    }
    @keyframes top-dismiss {
        0%,12% { top:-6px; animation-timing-function:cubic-bezier(.45,0,.8,.65); }
        58%,100% { top:calc(50% - 12px); }
    }
    @keyframes bottom-dismiss {
        0%,12% { bottom:-6px; animation-timing-function:cubic-bezier(.45,0,.8,.65); }
        58%,100% { bottom:calc(50% - 12px); }
    }
    @media (prefers-reduced-motion: reduce) {
        .projection-seed, .projection-line { display:none; }
        :host(.projection-opening) [data-projection-surface],
        :host(.projection-closing) [data-projection-surface],
        :host(.projection-opening) .content-slot,
        :host(.projection-closing) .content-slot,
        :host(.projection-opening) .top-construct,
        :host(.projection-closing) .top-construct,
        :host(.projection-opening) .bottom-construct,
        :host(.projection-closing) .bottom-construct { animation:none; }
    }
`;
