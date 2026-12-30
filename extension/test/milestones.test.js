const { getMilestones } = await import('../src/content/hud/systemWindows.js');

const profile = { handle: 'Hunter', hunterLevel: 12, hunterRank: { rating: 1450 }, metadata: { engineVersion: '1.2.0' } };

test('only a real same-hunter level increment produces a level-up notification', () => {
    expect(getMilestones(profile, { ...profile, hunterLevel: 13 })).toMatchObject([
        { title: 'LEVEL UP', message: 'Hunter Level 12 → 13', options: { color: 'var(--sys-color-level)' } }
    ]);
    expect(getMilestones(profile, profile)).toEqual([]);
    expect(getMilestones(profile, { ...profile, hunterLevel: 13, handle: 'Other' })).toEqual([]);
    expect(getMilestones(profile, { ...profile, hunterLevel: 50, metadata: { engineVersion: '1.3.0' } })).toEqual([]);
    expect(getMilestones(profile, { ...profile, hunterLevel: 11 })).toEqual([]);
});

test('rank promotions are actual tier increases, not demotions or within-tier rating changes', () => {
    expect(getMilestones(profile, { ...profile, hunterRank: { rating: 1700 } })[0].title).toBe('HUNTER PROMOTION');
    expect(getMilestones(profile, { ...profile, hunterRank: { rating: 1500 } })).toEqual([]);
    expect(getMilestones(profile, { ...profile, hunterRank: { rating: 1300 } })).toEqual([]);
});
