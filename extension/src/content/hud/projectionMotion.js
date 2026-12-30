// Shared timing for the window mask and its restrained line reveal.
export const PROJECTION_OPEN_MS = 420;
export const PROJECTION_CLOSE_MS = 260;

const FULL = 'inset(-12px -12px -12px -12px)';
const LINE = 'inset(calc(50% - 1px) -12px calc(50% - 1px) -12px)';
const POINT = 'inset(calc(50% - 1px) 50% calc(50% - 1px) 50%)';

export function projectionFrames(opening) {
    if (opening) return [
        { offset: 0, opacity: 0, clipPath: POINT },
        { offset: .20, opacity: 0, clipPath: LINE, easing: 'cubic-bezier(.18,.85,.32,1)' },
        { offset: .76, opacity: 1, clipPath: FULL },
        { offset: 1, opacity: 1, clipPath: FULL }
    ];
    return [
        { offset: 0, opacity: 1, clipPath: FULL, easing: 'cubic-bezier(.45,0,.8,.65)' },
        { offset: .68, opacity: 1, clipPath: LINE },
        { offset: .76, opacity: 0, clipPath: LINE },
        { offset: 1, opacity: 0, clipPath: POINT }
    ];
}
