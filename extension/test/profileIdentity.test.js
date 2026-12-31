import { jest } from '@jest/globals';
import { mountHunterAvatar, profileAvatarCandidates, resolveProfileIdentity } from '../src/content/profileIdentity.js';
import { scrapeProfilePhotos } from '../src/content/scrapers/profileScraper.js';

const photo = 'https://userpic.codeforces.org/123/photo.jpg';
const alternate = 'https://userpic.codeforces.org/123/avatar.jpg';
const placeholder = 'chrome-extension://local/assets/avatar-placeholder.svg';

test('scrapes the viewed profile photo and never the signed-in sidebar photo', () => {
    globalThis.location = { pathname: '/profile/OtherHunter' };
    const pageImage = {
        currentSrc: photo,
        getAttribute: key => key === 'src' ? '//userpic.codeforces.org/123/photo.jpg' : null
    };
    const querySelectorAll = jest.fn(selector => {
        expect(selector).toBe('.userbox .title-photo img, #pageContent .title-photo img');
        return [pageImage];
    });
    globalThis.document = { querySelectorAll };
    expect(profileAvatarCandidates(scrapeProfilePhotos('otherhunter'))).toEqual([photo]);
    expect(scrapeProfilePhotos('SignedInHunter')).toEqual([]);
    expect(querySelectorAll).toHaveBeenCalledTimes(1);
});

test('visible profile image takes precedence over the API placeholder and real alternate image', async () => {
    const fetchUser = jest.fn(async () => ({
        json: async () => ({ status: 'OK', result: [{
            handle: 'Hunter', titlePhoto: '//userpic.codeforces.org/no-title-photo.jpg',
            avatar: alternate, firstName: 'Test', lastName: 'Hunter'
        }] })
    }));
    const identity = await resolveProfileIdentity({ handle: 'Hunter', hunterLevel: 32 }, [photo], fetchUser);
    expect(identity).toMatchObject({ hunterLevel: 32, displayName: 'Test Hunter', avatarUrl: photo, avatarCandidates: [photo, alternate] });
    expect(fetchUser).toHaveBeenCalledTimes(1);
});

test('when API fails, use the visible photo and preserve existing identity data', async () => {
    const fetchUser = jest.fn(async () => { throw new Error('offline'); });
    const identity = await resolveProfileIdentity({ handle: 'Hunter', displayName: 'Cached Name', avatar: alternate }, [photo], fetchUser);
    expect(identity).toMatchObject({ displayName: 'Cached Name', avatarCandidates: [photo, alternate] });
});

test('API photo is used when the profile HTML does not provide a custom avatar', async () => {
    const fetchUser = async () => ({ json: async () => ({
        status: 'OK', result: [{ handle: 'hunter', titlePhoto: '//userpic.codeforces.org/123/photo.jpg', avatar: alternate }]
    }) });
    expect((await resolveProfileIdentity({ handle: 'Hunter' }, [], fetchUser)).avatarCandidates).toEqual([photo, alternate]);
});

test('identity rejects data from a different hunter and invalid or duplicate image URLs', async () => {
    const fetchUser = async () => ({ json: async () => ({
        status: 'OK', result: [{ handle: 'someoneElse', titlePhoto: alternate, firstName: 'Wrong' }]
    }) });
    const identity = await resolveProfileIdentity({ handle: 'Hunter', avatarUrl: photo }, [], fetchUser);
    expect(identity).toMatchObject({ displayName: 'Hunter', avatarCandidates: [photo] });
    expect(profileAvatarCandidates('javascript:alert(1)', 'data:image/gif;base64,abc', 'https://user:pass@example.org/photo', 'http://userpic.codeforces.org/123/photo.jpg', photo, '//cdn.codeforces.com/no-avatar.jpg')).toEqual([photo]);
});

test('image errors retry each real photo once before using the packaged placeholder', () => {
    globalThis.chrome = { runtime: { getURL: path => 'chrome-extension://local/' + path } };
    let listener;
    const img = {
        addEventListener: jest.fn((event, callback) => { expect(event).toBe('error'); listener = callback; }),
        removeEventListener: jest.fn((event, callback) => { expect(event).toBe('error'); expect(callback).toBe(listener); listener = null; })
    };
    mountHunterAvatar(img, { handle: 'Hunter', avatarCandidates: [photo, alternate], avatarUrl: photo });
    expect(img.src).toBe(photo);
    expect(img.alt).toBe('Profile picture of Hunter');
    listener();
    expect(img.src).toBe(alternate);
    listener();
    expect(img.src).toBe(placeholder);
    expect(listener).toBeNull();
});

test('no real avatar uses the local placeholder immediately without repeated retries', () => {
    globalThis.chrome = { runtime: { getURL: path => 'chrome-extension://local/' + path } };
    const img = { addEventListener: jest.fn(), removeEventListener: jest.fn() };
    mountHunterAvatar(img, { handle: 'Hunter', avatarUrl: '//userpic.codeforces.org/no-avatar.jpg' });
    expect(img.src).toBe(placeholder);
    expect(img.removeEventListener).toHaveBeenCalledTimes(1);
});

test('Hunter Analysis mounts the resolved avatar and links its secondary diamond directly to Razorpay', async () => {
    const showArchitectNote = jest.fn();
    jest.unstable_mockModule('../src/content/hud/systemWindows.js', () => ({
        showArchitectNote, showSystemInfo: jest.fn()
    }));
    jest.unstable_mockModule('../src/content/components/SystemHeader.js', () => ({
        SystemHeader: class { constructor() { this.element = {}; } }
    }));
    const { HunterAnalysis } = await import('../src/content/components/HunterAnalysis.js');
    const nodes = new Map();
    const getNode = selector => {
        if (!nodes.has(selector)) nodes.set(selector, {
            style: {}, addEventListener: jest.fn(), removeEventListener: jest.fn(), appendChild: jest.fn()
        });
        return nodes.get(selector);
    };
    globalThis.document = { createElement: () => ({
        style: {},
        attachShadow: () => ({
            innerHTML: '', querySelector: getNode, getElementById: getNode, querySelectorAll: () => []
        })
    }) };
    globalThis.chrome = { runtime: { getURL: path => 'chrome-extension://local/' + path, sendMessage: jest.fn() } };
    jest.useFakeTimers();
    try {
        const analysis = new HunterAnalysis();
        analysis.setProfiles({ handle: 'Hunter', displayName: 'Test Hunter', avatarCandidates: [photo, alternate] });
        expect(getNode('.avatar').src).toBe(photo);
        expect(getNode('.hunter-name').textContent).toBe('TEST HUNTER');
        const html = analysis.shadowRoot.innerHTML;
        expect(html).not.toContain('onerror=');
        expect(html).toContain('class="system-action hunter-reanalyze"');
        expect(html).toContain('class="system-action hunter-diamond"');
        expect(html).toContain('clip-path:polygon(evenodd,');
        expect(html).toContain('--sys-glass-border:#1EDBFF');
        expect(html).toContain('flex:0 0 32px; width:32px; height:32px; padding:0');
        expect(html).toContain('background-color:transparent');
        expect(html).toContain('<a id="btn-support" class="system-action hunter-diamond" href="https://pages.razorpay.com/SupportCFHunterSystemExtension" target="_blank" rel="noopener noreferrer"');
        expect(html).toContain('aria-label="Support CF Hunter System on Razorpay (opens in a new tab)"');
        expect(getNode('btn-support').addEventListener).not.toHaveBeenCalled();
        expect(showArchitectNote).not.toHaveBeenCalled();
        const [reanalyzeEvent, reanalyze] = getNode('btn-reanalyze').addEventListener.mock.calls[0];
        expect(reanalyzeEvent).toBe('click');
        reanalyze({ stopPropagation: jest.fn() });
        expect(getNode('btn-reanalyze').disabled).toBe(true);
        expect(getNode('btn-reanalyze').innerText).toBe('ANALYZING...');
        expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type:'REFRESH_HUNTER', handle:'Hunter' }, expect.any(Function));
    } finally {
        jest.clearAllTimers();
        jest.useRealTimers();
    }
});
