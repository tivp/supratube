// Solo lectura de anuncios en el reproductor. Sin hooks globales ni bloqueo anti-adblock.

export function resolveAdBlockEnabled() {
    return false;
}

export function getAntiAdblockRotator() {
    return {
        state: 'none',
        trackVideo() {},
        advanceState() { return 'none'; },
        markPlayable() {},
        restoreVisibility() {},
        disable() {}
    };
}

export function installLayer0AdPrune() {}

export function syncAdStylesState() {}

export function injectAdStyles() {}

export function isAdPlaying(player) {
    if (!player) return false;
    if (player.classList?.contains?.('ad-showing') || player.classList?.contains?.('ad-interrupting')) {
        return true;
    }
    return Boolean(
        player.querySelector?.('.ytp-ad-countdown') ||
        player.querySelector?.('.ytp-ad-simple-ad-badge') ||
        player.querySelector?.('.ytp-ad-persistent-progress-bar-container')
    );
}

export function dismissEnforcement() {
    return false;
}

export function trySkipAd() {
    return false;
}
