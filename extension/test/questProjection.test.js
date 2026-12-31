import { questObjectiveForUrl } from '../src/content/hud/questAnalysisEntry.js';

const target = { contestId: 123, index: 'A1' };
const targets = [target, { contestId: 456, index: 'A1' }];
test.each([
    'https://codeforces.com/problemset/problem/123/A1',
    'https://codeforces.com/contest/123/problem/A1?locale=en',
    'https://codeforces.com/contest/123/problem/a1/',
])('matches the exact assigned problem identity: %s', url => {
    expect(questObjectiveForUrl(targets, url)).toBe(target);
});
test.each([
    'https://codeforces.com/contest/789/problem/A1',
    'https://codeforces.com/problemset/problem/123/A',
    'https://codeforces.com/gym/123/problem/A1',
    'https://codeforces.com/contest/123/problem/A1/submit',
    'https://codeforces.com/contest/123',
    'https://example.com/problemset/problem/123/A1',
    'not a URL',
    undefined,
])('does not label unrelated routes as quest targets: %s', url => {
    expect(questObjectiveForUrl(targets, url)).toBeNull();
});
