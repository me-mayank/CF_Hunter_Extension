import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from '../hud/projectionMotion.js';

// One quiet luminous line outside the surface mask. No particles, rings,
// bloom, grid construction, sweeping flashes or screen shake.
export const lineEffect = '<div class="projection-line" aria-hidden="true"></div>';

export const projectionStyles = `
    .projection-stage { position:relative; display:block; width:100%; min-height:0; }
    .projection-line {
        position:absolute; top:calc(50% - .5px); left:0; right:0; height:1px;
        z-index:30; opacity:0; pointer-events:none; transform-origin:center;
        background:linear-gradient(90deg, var(--sys-glow), #eee5ff, var(--sys-glow));
        box-shadow:0 0 5px var(--sys-glow);
    }

    :host(.projection-opening) .projection-line {
        animation:line-reveal ${PROJECTION_OPEN_MS}ms both;
    }
    :host(.projection-closing) .projection-line {
        animation:line-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }
    :host(.projection-opening) .content-slot {
        animation:content-reveal ${PROJECTION_OPEN_MS}ms both;
    }
    :host(.projection-closing) .content-slot {
        animation:content-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }

    /* The existing frame rails follow the moving mask rather than flying
       outward as separate pieces. */
    :host(.projection-opening) .top-construct {
        animation:top-reveal ${PROJECTION_OPEN_MS}ms both;
    }
    :host(.projection-opening) .bottom-construct {
        animation:bottom-reveal ${PROJECTION_OPEN_MS}ms both;
    }
    :host(.projection-closing) .top-construct {
        animation:top-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }
    :host(.projection-closing) .bottom-construct {
        animation:bottom-dismiss ${PROJECTION_CLOSE_MS}ms both;
    }

    @keyframes line-reveal {
        0% { opacity:0; transform:scaleX(0); animation-timing-function:ease-out; }
        20% { opacity:.9; transform:scaleX(1); }
        46%,100% { opacity:0; transform:scaleX(1); }
    }
    @keyframes line-dismiss {
        0%,48% { opacity:0; transform:scaleX(1); }
        68% { opacity:.8; transform:scaleX(1); }
        76% { opacity:.8; transform:scaleX(1); animation-timing-function:ease-in; }
        100% { opacity:0; transform:scaleX(0); }
    }
    @keyframes content-reveal {
        0%,52% { opacity:0; }
        100% { opacity:1; }
    }
    @keyframes content-dismiss {
        0% { opacity:1; }
        32%,100% { opacity:0; }
    }
    @keyframes top-reveal {
        0%,20% { top:calc(50% - 12px); animation-timing-function:cubic-bezier(.18,.85,.32,1); }
        76%,100% { top:-6px; }
    }
    @keyframes bottom-reveal {
        0%,20% { bottom:calc(50% - 12px); animation-timing-function:cubic-bezier(.18,.85,.32,1); }
        76%,100% { bottom:-6px; }
    }
    @keyframes top-dismiss {
        0% { top:-6px; animation-timing-function:cubic-bezier(.45,0,.8,.65); }
        68%,100% { top:calc(50% - 12px); }
    }
    @keyframes bottom-dismiss {
        0% { bottom:-6px; animation-timing-function:cubic-bezier(.45,0,.8,.65); }
        68%,100% { bottom:calc(50% - 12px); }
    }
    @media (prefers-reduced-motion: reduce) {
        .projection-line { display:none; }
        :host(.projection-opening) .content-slot,
        :host(.projection-closing) .content-slot,
        :host(.projection-opening) .top-construct,
        :host(.projection-closing) .top-construct,
        :host(.projection-opening) .bottom-construct,
        :host(.projection-closing) .bottom-construct { animation:none; }
    }
`;
