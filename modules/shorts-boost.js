// Módulo neutralizado para evitar interferencias con YouTube y conservar ORDEN_MODULOS.

export function resolveYtOptimizerEnabled() {
    return false;
}

export function ensureWatchPlayerReady() {
    return () => {};
}

export function ensureShortsVideoPlaying() {
    return () => {};
}

export function createYouTubeOptimizerController() {
    return {
        tick() { return false; },
        destroy() {}
    };
}
