// Shared timing for the window mask and its restrained line reveal.
export const PROJECTION_OPEN_MS = 720;
export const PROJECTION_CLOSE_MS = 460;

const FULL = 'inset(-12px -12px -12px -12px)';
const LINE = 'inset(calc(50% - 1px) -12px calc(50% - 1px) -12px)';
const POINT = 'inset(calc(50% - 1px) 50% calc(50% - 1px) 50%)';

export function projectionFrames(opening) {
    if (opening) return [
        { offset: 0, opacity: 0, clipPath: POINT },
        { offset: .30, opacity: 0, clipPath: LINE, easing: 'cubic-bezier(.18,.85,.32,1)' },
        { offset: .80, opacity: 1, clipPath: FULL },
        { offset: 1, opacity: 1, clipPath: FULL }
    ];
    return [
        { offset: 0, opacity: 1, clipPath: FULL },
        { offset: .12, opacity: 1, clipPath: FULL, easing: 'cubic-bezier(.45,0,.8,.65)' },
        { offset: .58, opacity: 1, clipPath: LINE },
        { offset: .66, opacity: 0, clipPath: LINE },
        { offset: 1, opacity: 0, clipPath: POINT }
    ];
}
