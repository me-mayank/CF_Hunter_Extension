// Installation-scoped, local-only onboarding. A lock ensures concurrent tabs
// cannot both consume the welcome note; an update is not a fresh install.
const KEY = 'hunter.architectWelcomePending';
export function createArchitectOnboarding(storage, withLock) {
    return {
        install(reason) {
            if (reason !== 'install') return Promise.resolve();
            return withLock(KEY, () => storage.set({ [KEY]: true }));
        },
        claim() {
            return withLock(KEY, async () => {
                if ((await storage.get(KEY))[KEY] !== true) return false;
                await storage.set({ [KEY]: false });
                return true;
            });
        }
    };
}
