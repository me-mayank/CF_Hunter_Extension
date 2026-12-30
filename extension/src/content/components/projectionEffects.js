import { PROJECTION_OPEN_MS, PROJECTION_CLOSE_MS } from '../hud/projectionMotion.js';

// Small, deterministic sparks. Their offsets converge into the center on
// opening and disperse from the same center after the frame collapses.
const sparks = [
    [-78,-27,3], [-56,-56,2], [-12,-82,3], [37,-69,2],
    [75,-38,3], [86,12,2], [57,58,3], [11,83,2],
    [-43,65,3], [-81,29,2], [-35,-30,2], [31,39,2]
];

export const surfaceEffects = `
    <div class="projection-grid" aria-hidden="true"></div>
    <div class="projection-scan" aria-hidden="true"></div>
`;

export const energyEffects = `
    <div class="projection-energy" aria-hidden="true">
        <div class="energy-bloom"></div>
        <div class="energy-ring ring-a"></div>
        <div class="energy-ring ring-b"></div>
        <div class="energy-particles">
            ${sparks.map(([x, y, size], index) => `<i style="--dx:${x}px;--dy:${y}px;--spark-size:${size}px;--spark-delay:${index % 4 * 12}ms"></i>`).join('')}
        </div>
        <div class="projection-rift"><i class="rift-tip left"></i><i class="rift-tip right"></i></div>
        <div class="energy-core"></div>
    </div>
`;

export const projectionStyles = `
    /* The frame stays at its full layout size. Only its surface is masked. */
    .projection-stage { position:relative; display:block; width:100%; min-height:0; }
    .projection-energy {
        position:absolute; inset:0; pointer-events:none; overflow:visible; z-index:30;
    }
    .energy-core, .energy-bloom, .energy-ring, .energy-particles i, .projection-rift,
    .projection-grid, .projection-scan { position:absolute; opacity:0; pointer-events:none; }

    /* Unclipped white-hot nucleus surrounded by a violet/cyan energy field. */
    .energy-core {
        top:50%; left:50%; width:14px; height:14px; margin:-7px 0 0 -7px;
        border-radius:50%; background:#fff;
        background:radial-gradient(circle, #fff 20%, #d4faff 48%, #b995ff 75%, #7b2dff 100%);
        box-shadow:0 0 8px 3px #f0faff, 0 0 22px 9px #b376ff, 0 0 55px 14px #38caff99;
    }
    .energy-bloom {
        left:50%; top:50%; width:180px; height:180px; margin:-90px 0 0 -90px;
        border-radius:50%;
        background:radial-gradient(circle, #d8f7ff80 0%, #b654ff5c 13%, #7838ff28 36%, transparent 70%);
    }
    .energy-ring {
        top:50%; left:50%; width:96px; height:96px; margin:-48px 0 0 -48px;
        border-radius:50%; border:1px solid #cba5ffb0;
        box-shadow:0 0 11px #9d00ff99, inset 0 0 7px #67dcff55;
    }
    .ring-b {
        width:70px; height:70px; margin:-35px 0 0 -35px;
        border-color:#76dfff88; border-style:dashed;
    }
    .energy-particles i {
        top:50%; left:50%; width:var(--spark-size); height:var(--spark-size);
        border-radius:50%; background:#d6faff;
        box-shadow:0 0 7px 1px #64cfff, 0 0 13px #a053ff;
    }

    /* A continuous beam shoots outwards, with energized ends and a soft bloom. */
    .projection-rift {
        top:calc(50% - 1.5px); left:0; width:100%; height:3px;
        background:linear-gradient(90deg, #8d5cff 0%, #d9faff 9%, #f7faff 50%, #d9faff 91%, #8d5cff 100%);
        border-radius:4px; transform-origin:center;
        box-shadow:0 0 7px 2px #c6a3ff, 0 0 18px 5px #9d00ff91, 0 0 32px 6px #4bcfff35;
    }
    .projection-rift::before {
        content:''; position:absolute; inset:-8px -12px;
        background:linear-gradient(90deg, transparent, #d0a3ff48 10%, #a8edff55 50%, #d0a3ff48 90%, transparent);
        filter:blur(5px);
    }
    .rift-tip {
        position:absolute; top:50%; width:11px; height:11px; border-radius:50%;
        background:#f1efff; box-shadow:0 0 13px 3px #c47bff, 0 0 22px 6px #86dfff66;
        transform:translateY(-50%);
    }
    .rift-tip.left { left:-3px; } .rift-tip.right { right:-3px; }

    /* The energy plane constructs a wireframe and then a scanning glass panel. */
    .projection-grid {
        inset:0; z-index:8; transform-origin:center;
        background-image:
            linear-gradient(rgba(169,111,255,.32) 1px, transparent 1px),
            linear-gradient(90deg, rgba(100,215,255,.25) 1px, transparent 1px);
        background-size:24px 24px;
        background-position:center;
        box-shadow:inset 0 0 28px rgba(163,76,255,.16);
    }
    .projection-scan {
        z-index:12; left:0; width:100%; height:28px; top:0;
        background:linear-gradient(180deg, transparent, #ac70ff2c 58%, #bcf1ffb0 94%, #e0f8ff 100%);
        box-shadow:0 7px 18px #a465ff55;
        transform-origin:center;
    }

    :host(.projection-opening) .energy-core { animation:core-ignite ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .energy-bloom { animation:bloom-ignite ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .ring-a { animation:ring-gather ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .ring-b { animation:ring-gather-inner ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .energy-particles i { animation:spark-in ${PROJECTION_OPEN_MS}ms var(--spark-delay) both; }
    :host(.projection-opening) .projection-rift { animation:rift-open ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .top-construct { animation:rail-top-open ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .bottom-construct { animation:rail-bottom-open ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .side-module-left,
    :host(.projection-opening) .side-module-right,
    :host(.projection-opening) .corner-tl, :host(.projection-opening) .corner-tr,
    :host(.projection-opening) .corner-bl, :host(.projection-opening) .corner-br {
        animation:construct-appear ${PROJECTION_OPEN_MS}ms both;
    }
    :host(.projection-opening) .projection-grid { animation:grid-build ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .projection-scan { animation:scan-resolve ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) #glass-container { animation:glass-build ${PROJECTION_OPEN_MS}ms both; }
    :host(.projection-opening) .content-slot { animation:content-resolve ${PROJECTION_OPEN_MS}ms both; }

    :host(.projection-closing) .energy-core { animation:core-disperse ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .energy-bloom { animation:bloom-disperse ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .ring-a, :host(.projection-closing) .ring-b {
        animation:ring-disperse ${PROJECTION_CLOSE_MS}ms both;
    }
    :host(.projection-closing) .energy-particles i { animation:spark-out ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .projection-rift { animation:rift-close ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .top-construct { animation:rail-top-close ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .bottom-construct { animation:rail-bottom-close ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .side-module-left,
    :host(.projection-closing) .side-module-right,
    :host(.projection-closing) .corner-tl, :host(.projection-closing) .corner-tr,
    :host(.projection-closing) .corner-bl, :host(.projection-closing) .corner-br {
        animation:construct-disappear ${PROJECTION_CLOSE_MS}ms both;
    }
    :host(.projection-closing) .projection-grid { animation:grid-collapse ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .projection-scan { animation:scan-collapse ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) #glass-container { animation:glass-collapse ${PROJECTION_CLOSE_MS}ms both; }
    :host(.projection-closing) .content-slot { animation:content-collapse ${PROJECTION_CLOSE_MS}ms both; }

    @keyframes core-ignite {
        0% { opacity:0; transform:scale(.15); }
        12% { opacity:.8; transform:scale(.55); }
        21% { opacity:1; transform:scale(1.35); }
        31% { opacity:.8; transform:scale(.7); }
        41%,100% { opacity:0; transform:scale(.25); }
    }
    @keyframes bloom-ignite {
        0% { opacity:0; transform:scale(.25); }
        15% { opacity:.6; transform:scale(.65); }
        24% { opacity:.9; transform:scale(1); }
        42% { opacity:.18; transform:scale(1.45); }
        55%,100% { opacity:0; transform:scale(1.55); }
    }
    @keyframes ring-gather {
        0% { opacity:0; transform:scale(1.48); }
        8% { opacity:.6; }
        21% { opacity:.8; transform:scale(.24); }
        38% { opacity:0; transform:scale(1.7); }
        100% { opacity:0; }
    }
    @keyframes ring-gather-inner {
        0% { opacity:0; transform:scale(1.7) rotate(-40deg); }
        10% { opacity:.6; }
        22% { opacity:.9; transform:scale(.32) rotate(20deg); }
        42%,100% { opacity:0; transform:scale(1.8) rotate(70deg); }
    }
    @keyframes spark-in {
        0% { opacity:0; transform:translate(var(--dx),var(--dy)) scale(.4); }
        7% { opacity:.8; }
        21% { opacity:1; transform:translate(0,0) scale(1); }
        28%,100% { opacity:0; transform:translate(0,0) scale(.2); }
    }
    @keyframes rift-open {
        0%,16% { opacity:0; transform:scaleX(.015); }
        22% { opacity:1; transform:scaleX(.05); animation-timing-function:cubic-bezier(.14,.88,.28,1); }
        36% { opacity:1; transform:scaleX(1); }
        48% { opacity:.65; }
        66%,100% { opacity:0; transform:scaleX(1); }
    }
    @keyframes rail-top-open {
        0%,36% { top:calc(50% - 12px); }
        65%,100% { top:-6px; }
    }
    @keyframes rail-bottom-open {
        0%,36% { bottom:calc(50% - 12px); }
        65%,100% { bottom:-6px; }
    }
    @keyframes construct-appear {
        0%,42% { opacity:0; }
        60% { opacity:1; filter:drop-shadow(0 0 6px #b785ff); }
        80%,100% { opacity:1; filter:none; }
    }
    @keyframes grid-build {
        0%,35% { opacity:0; transform:scaleY(.02); }
        44% { opacity:.65; }
        65% { opacity:.8; transform:scaleY(1); }
        83% { opacity:.15; }
        100% { opacity:0; }
    }
    @keyframes scan-resolve {
        0%,56% { opacity:0; top:0; }
        62% { opacity:.72; }
        82% { opacity:.85; top:calc(100% - 28px); }
        91%,100% { opacity:0; top:calc(100% - 28px); }
    }
    @keyframes glass-build {
        0%,42% { opacity:0; }
        59% { opacity:.48; }
        79%,100% { opacity:1; }
    }
    @keyframes content-resolve {
        0%,66% { opacity:0; transform:translateY(4px); }
        75% { opacity:.6; transform:translate(-2px,1px); filter:drop-shadow(3px 0 #cb66ff) drop-shadow(-3px 0 #38e1ff); }
        82% { opacity:.88; transform:translate(1px,-1px); filter:drop-shadow(-2px 0 #cb66ff) drop-shadow(2px 0 #38e1ff); }
        93%,100% { opacity:1; transform:none; filter:none; }
    }

    @keyframes content-collapse {
        0% { opacity:1; transform:none; }
        10% { opacity:.75; transform:translate(1px,0); filter:drop-shadow(2px 0 #c766ff) drop-shadow(-2px 0 #38e1ff); }
        28%,100% { opacity:0; transform:translateY(-3px); filter:none; }
    }
    @keyframes glass-collapse {
        0%,16% { opacity:1; }
        44%,100% { opacity:0; }
    }
    @keyframes scan-collapse {
        0% { opacity:0; top:calc(100% - 28px); }
        8% { opacity:.7; }
        30% { opacity:.75; top:0; }
        44%,100% { opacity:0; top:0; }
    }
    @keyframes grid-collapse {
        0% { opacity:0; transform:scaleY(1); }
        20% { opacity:.65; }
        56% { opacity:.6; transform:scaleY(.02); }
        68%,100% { opacity:0; transform:scaleY(.02); }
    }
    @keyframes construct-disappear {
        0%,24% { opacity:1; }
        37% { opacity:.7; filter:drop-shadow(0 0 5px #b785ff); }
        55%,100% { opacity:0; }
    }
    @keyframes rail-top-close {
        0%,22% { top:-6px; }
        56%,100% { top:calc(50% - 12px); }
    }
    @keyframes rail-bottom-close {
        0%,22% { bottom:-6px; }
        56%,100% { bottom:calc(50% - 12px); }
    }
    @keyframes rift-close {
        0%,28% { opacity:0; transform:scaleX(1); }
        56% { opacity:1; transform:scaleX(1); animation-timing-function:cubic-bezier(.55,.05,.95,.6); }
        78% { opacity:1; transform:scaleX(.025); }
        86%,100% { opacity:0; transform:scaleX(.012); }
    }
    @keyframes core-disperse {
        0%,62% { opacity:0; transform:scale(.2); }
        79% { opacity:1; transform:scale(1.35); }
        90% { opacity:.65; transform:scale(.65); }
        100% { opacity:0; transform:scale(.08); }
    }
    @keyframes bloom-disperse {
        0%,67% { opacity:0; transform:scale(.2); }
        81% { opacity:.75; transform:scale(.85); }
        100% { opacity:0; transform:scale(1.55); }
    }
    @keyframes ring-disperse {
        0%,73% { opacity:0; transform:scale(.18); }
        81% { opacity:.8; }
        100% { opacity:0; transform:scale(1.55); }
    }
    @keyframes spark-out {
        0%,77% { opacity:0; transform:translate(0,0) scale(.4); }
        82% { opacity:.9; }
        100% { opacity:0; transform:translate(var(--dx),var(--dy)) scale(.1); }
    }
    @media (prefers-reduced-motion: reduce) {
        .projection-energy, .projection-grid, .projection-scan { display:none; }
    }
`;
