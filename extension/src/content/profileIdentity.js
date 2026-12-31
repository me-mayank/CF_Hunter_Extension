// A hunter's identity is presentation data, not engine progression state.
// Prefer the photo Codeforces is already showing on this profile page.
export function profileAvatarCandidates(...sources) {
    const urls = [];
    for (const source of sources.flat()) {
        if (typeof source !== 'string' || !source.trim()) continue;
        try {
            const url = new URL(source.trim(), 'https://codeforces.com/');
            if (url.protocol === 'http:') url.protocol = 'https:';
            if (url.protocol !== 'https:' || url.username || url.password) continue;
            // A default picture must never displace a real profile photo.
            if (/\/(?:no-avatar|no-title-photo|no-photo)(?:[._-]|$)/i.test(url.pathname)) continue;
            if (!urls.includes(url.href)) urls.push(url.href);
        } catch { /* Ignore malformed image candidates. */ }
    }
    return urls;
}

export async function resolveProfileIdentity(profile, pagePhotos = [], fetchUser = fetch) {
    let user = {};
    try {
        const url = new URL('/api/user.info', 'https://codeforces.com');
        url.searchParams.set('handles', profile.handle);
        const response = await fetchUser(url.href, { signal: AbortSignal.timeout(6000) });
        const data = await response.json();
        const result = data.status === 'OK' && Array.isArray(data.result) ? data.result[0] : null;
        // Never attach another hunter's identity to this HUD.
        if (result?.handle?.toLowerCase() === profile.handle?.toLowerCase()) user = result;
    } catch { /* The HTML photo and cached identity remain usable. */ }

    const candidates = profileAvatarCandidates(
        pagePhotos, user.titlePhoto, user.avatar,
        profile.avatarCandidates || [], profile.avatarUrl, profile.titlePhoto, profile.avatar
    );
    const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ')
        || profile.displayName || profile.handle;
    return { ...profile, displayName, avatarCandidates: candidates, avatarUrl: candidates[0] };
}

// Set URL attributes through DOM properties, not interpolated HTML or inline
// onerror handlers (which page CSP may block). Try each source exactly once.
export function mountHunterAvatar(image, profile) {
    const candidates = profileAvatarCandidates(
        profile.avatarCandidates || [], profile.avatarUrl, profile.titlePhoto, profile.avatar
    );
    const placeholder = chrome.runtime.getURL('assets/avatar-placeholder.svg');
    let index = 0;
    image.alt = 'Profile picture of ' + (profile.handle || 'Hunter');
    const advance = () => {
        if (index < candidates.length) {
            image.src = candidates[index++];
        } else {
            image.removeEventListener('error', advance);
            image.src = placeholder;
        }
    };
    image.addEventListener('error', advance);
    advance();
}
