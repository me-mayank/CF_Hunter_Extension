(async () => {
    try {
        const src = chrome.runtime.getURL("src/content/main.js");
        const module = await import(src);
        await module.main();
    } catch (e) {
        console.error("Hunter System failed to load:", e);
    }
})();
