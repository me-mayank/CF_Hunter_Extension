const STATE_KEY = 'hunter_system_hud_state';

export function saveHUDState(state) {
    try {
        sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch(e) {}
}

export function loadHUDState() {
    try {
        const stored = sessionStorage.getItem(STATE_KEY);
        if (!stored) return null;
        const parsed = JSON.parse(stored);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        return {
            collapsed: parsed.collapsed === true,
            left: typeof parsed.left === 'string' ? parsed.left : null,
            top: typeof parsed.top === 'string' ? parsed.top : null
        };
    } catch(e) {
        return null;
    }
}
