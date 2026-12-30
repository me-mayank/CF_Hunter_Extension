import { getBackendMode } from '../src/shared/constants.js';
const status = document.getElementById('status');

const backendSelect = document.getElementById('backendMode');
const previews = document.getElementById('projectionPreviews');
getBackendMode().then(mode => {
    backendSelect.value = mode;
    previews.hidden = mode === 'production';
});
backendSelect.addEventListener('change', async () => {
    await chrome.storage.local.set({ backendMode: backendSelect.value });
    previews.hidden = backendSelect.value === 'production';
    status.textContent = 'Backend changed. Reload your Codeforces tab.';
});

for (const button of previews.querySelectorAll('[data-preview]')) {
    button.addEventListener('click', async () => {
        try {
            const tabs = await chrome.tabs.query({ url: 'https://codeforces.com/*' });
            const tab = tabs.find(tab => tab.active) || tabs.sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
            if (!tab) { status.textContent = 'Open a Codeforces tab first.'; return; }
            const result = await chrome.tabs.sendMessage(tab.id, { type: 'PREVIEW_SYSTEM_WINDOW', action: button.dataset.preview });
            status.textContent = result?.ok ? 'Preview opened on Codeforces.' : 'Select a development backend.';
        } catch {
            status.textContent = 'Reload the extension and Codeforces tab, then try again.';
        }
    });
}
