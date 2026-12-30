// Surface clipping and the unmasked energy effects share a single timeline.
export const PROJECTION_OPEN_MS = 1750;
export const PROJECTION_CLOSE_MS = 1150;

const FULL = 'inset(-12px -12px -12px -12px)';
const RIFT = 'inset(calc(50% - 2px) -12px calc(50% - 2px) -12px)';
const CORE = 'inset(calc(50% - 4px) calc(50% - 4px) calc(50% - 4px) calc(50% - 4px))';

// Only the physical holographic surface is clipped. Light, sparks and the
// rift's energy bloom live on a separate unmasked layer.
export function projectionFrames(opening) {
    if (opening) return [
        { offset: 0, opacity: 0, clipPath: CORE },
        { offset: .22, opacity: 0, clipPath: CORE, easing: 'cubic-bezier(.15,.8,.2,1)' },
        { offset: .36, opacity: 1, clipPath: RIFT, easing: 'cubic-bezier(.16,.85,.3,1)' },
        { offset: .65, opacity: 1, clipPath: FULL },
        { offset: 1, opacity: 1, clipPath: FULL }
    ];
    return [
        { offset: 0, opacity: 1, clipPath: FULL },
        { offset: .22, opacity: 1, clipPath: FULL, easing: 'cubic-bezier(.5,.05,.9,.35)' },
        { offset: .56, opacity: 1, clipPath: RIFT, easing: 'cubic-bezier(.5,.05,.9,.35)' },
        { offset: .79, opacity: 0, clipPath: CORE },
        { offset: 1, opacity: 0, clipPath: CORE }
    ];
}
