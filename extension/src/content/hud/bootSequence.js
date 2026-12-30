let hasBooted = false;

export function runBootSequence(container, contentEl, onComplete) {
    if (hasBooted) {
        onComplete();
        return;
    }
    hasBooted = true;

    // The shared frame handles the opening sequence and sound independently.
    onComplete();
}
