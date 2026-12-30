let soundEnabled = false;
const toggles = new Set();
const activeCues = new Set();

function syncSoundControls() {
    for (const ref of toggles) {
        const button = ref.deref();
        if (!button) { toggles.delete(ref); continue; }
        button.textContent = soundEnabled ? 'SOUND ON' : 'SOUND OFF';
        button.setAttribute('aria-pressed', String(soundEnabled));
        button.title = soundEnabled ? 'Mute System sounds' : 'Enable System sounds';
    }
    if (!soundEnabled) {
        for (const audio of activeCues) audio.pause();
        activeCues.clear();
    }
}

export function bindSoundToggle(button) {
    toggles.add(new WeakRef(button));
    syncSoundControls();
    button.onclick = () => {
        soundEnabled = !soundEnabled;
        syncSoundControls();
        chrome.storage.local.set({ soundEnabled });
    };
}


// Listen to options toggle
chrome.storage.local.get(['soundEnabled'], (res) => {
    soundEnabled = !!res.soundEnabled;
    syncSoundControls();
});
chrome.storage.onChanged.addListener((changes) => {
    if (changes.soundEnabled) {
        soundEnabled = !!changes.soundEnabled.newValue;
        syncSoundControls();
    }
});

let audioCtx = null;

function getContext() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtx;
}

export function playTick() {
    if (!soundEnabled) return;
    try {
        const ctx = getContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(600, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.02);
        
        gain.gain.setValueAtTime(0.03, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.02);
        
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.02);
    } catch(e) {}
}

export function playCue(name) {
    if (!soundEnabled || document.hidden) return;
    const audio = new Audio(chrome.runtime.getURL('assets/sounds/' + name + '.wav'));
    audio.volume = 0.65;
    activeCues.add(audio);
    audio.addEventListener('ended', () => activeCues.delete(audio), { once: true });
    audio.play().catch(() => activeCues.delete(audio));
}
