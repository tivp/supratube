// Modo ligero para YouTube Shorts: frena temporizadores, fugas de Polymer y renderizado fuera de vista.

export const SHORTS_PERF_FLAGS = Object.freeze({
    web_animated_actions: false,
    web_animated_like: false,
    web_animated_like_lazy_load: false,
    smartimation_background: false,
    kevlar_measure_ambient_mode_idle: false,
    kevlar_watch_cinematics: false,
    kevlar_watch_cinematics_invisible: false,
    web_cinematic_theater_mode: false,
    web_cinematic_fullscreen: false,
    web_cinematic_masthead: false,
    enable_cinematic_blur_desktop_loading: false
});

const LEAK_RESET_TAGS = new Set([
    'yt-player-seek-continuation',
    'yt-payments-manager',
    'yt-visibility-monitor',
    'yt-live-chat-replay-continuation',
    'yt-reload-continuation',
    'yt-timed-continuation'
]);

const LEAK_CLASSLESS_TAGS = new Set([
    'yt-attributed-string',
    'yt-image'
]);

const SHORTS_BOOST_CSS_ID = 'supratube-shorts-boost-css';
const SHORTS_BOOST_CSS = `
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer:not([is-active]) {
        content-visibility: auto !important;
        contain: layout style paint !important;
        contain-intrinsic-size: 1px 100vh !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer:not([is-active]) * {
        animation: none !important;
        transition: none !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-shorts #cinematics,
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer #cinematics,
    html[data-supratube-shorts-boost="1"] #cinematics.ytd-shorts,
    html[data-supratube-shorts-boost="1"] #ambient-container {
        display: none !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-shorts *,
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer *,
    html[data-supratube-shorts-boost="1"] #frosted-glass.ytd-app,
    html[data-supratube-shorts-boost="1"] #background.ytd-masthead {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-shorts tp-yt-paper-ripple,
    html[data-supratube-shorts-boost="1"] ytd-shorts .smartimation__border,
    html[data-supratube-shorts-boost="1"] ytd-shorts lottie-player {
        display: none !important;
        animation: none !important;
    }
`;

export function applyShortsExperimentFlags(win = typeof window !== 'undefined' ? window : null) {
    if (!win) return false;
    let updated = false;
    const targets = [
        win?.ytcfg?.data_?.EXPERIMENT_FLAGS,
        win?.yt?.config_?.EXPERIMENT_FLAGS
    ];
    for (let i = 0; i < targets.length; i++) {
        const flags = targets[i];
        if (!flags || typeof flags !== 'object') continue;
        try {
            Object.assign(flags, SHORTS_PERF_FLAGS);
            updated = true;
        } catch {}
    }
    return updated;
}

export function installPolymerMemoryFix(win = typeof window !== 'undefined' ? window : null) {
    const El = win?.Element || (typeof Element !== 'undefined' ? Element : null);
    const proto = El?.prototype;
    if (!win || !proto || win.__supratubePolymerMemFix) return false;
    try {
        const desc = Object.getOwnPropertyDescriptor(proto, 'usePatchedLifecycles');
        if (desc && desc.configurable === false) return false;
        const wm = new WeakMap();
        Object.defineProperty(proto, 'usePatchedLifecycles', {
            configurable: true,
            enumerable: false,
            get() {
                const val = wm.get(this);
                if (val === undefined) return true;
                if (val === 0) return false;
                if (val && !this.isConnected && !this.classList?.contains?.('style-scope')) {
                    return false;
                }
                return val;
            },
            set(nv) {
                const tag = String(this.nodeName || '').toLowerCase();
                let nextVal = nv;
                if (LEAK_RESET_TAGS.has(tag)) {
                    nextVal = 0;
                } else if (LEAK_CLASSLESS_TAGS.has(tag) && !(this.classList && this.classList.length > 0)) {
                    nextVal = 0;
                }
                wm.set(this, nextVal);
            }
        });
        win.__supratubePolymerMemFix = true;
        return true;
    } catch {
        return false;
    }
}

export function installShortsCpuTamer({
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    isEnabled = () => true
} = {}) {
    if (!win || typeof win.setTimeout !== 'function' || typeof win.setInterval !== 'function') {
        return false;
    }
    win.__supratubeShortsBoostEnabled = typeof isEnabled === 'function' ? isEnabled : () => true;
    if (win.__supratubeShortsCpuTamer) return false;

    const origSetTimeout = win.setTimeout;
    const origSetInterval = win.setInterval;
    const origClearTimeout = typeof win.clearTimeout === 'function' ? win.clearTimeout : null;
    const origClearInterval = typeof win.clearInterval === 'function' ? win.clearInterval : null;
    const origRaf = typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null;

    const isShortsActive = () => {
        try {
            const path = String(win.location?.pathname || '');
            return path.startsWith('/shorts/') && Boolean(win.__supratubeShortsBoostEnabled?.());
        } catch {
            return false;
        }
    };

    let lastTimeupdateAt = 0;
    try {
        doc?.addEventListener?.('timeupdate', () => {
            if (isShortsActive()) lastTimeupdateAt = Date.now();
        }, { capture: true, passive: true });
    } catch {}

    let pendingRaf = null;
    let rafWaiters = [];
    let safetyTimerId = null;
    const pendingSet = new Set();

    const flushRafWaiters = () => {
        if (safetyTimerId !== null) {
            try { origClearTimeout?.call(win, safetyTimerId); } catch {}
            safetyTimerId = null;
        }
        pendingRaf = null;
        if (!rafWaiters.length) return;
        const batch = rafWaiters;
        rafWaiters = [];
        for (let i = 0; i < batch.length; i++) {
            try { batch[i](); } catch {}
        }
    };

    const scheduleRafGate = cb => {
        rafWaiters.push(cb);
        if (pendingRaf !== null) return;
        if (origRaf) {
            pendingRaf = origRaf(flushRafWaiters);
            safetyTimerId = origSetTimeout.call(win, flushRafWaiters, 125);
        } else {
            pendingRaf = origSetTimeout.call(win, flushRafWaiters, 16);
        }
    };

    const wrapTimer = (origFn, isInterval) => {
        const wrapped = function (fn, delay) {
            const extraArgs = arguments.length > 2 ? Array.prototype.slice.call(arguments, 2) : null;
            const ms = Number(delay) || 0;
            if (typeof fn !== 'function' || ms === 17000 || !isShortsActive()) {
                return origFn.apply(this, arguments);
            }
            if (doc?.hidden && ms > 0 && ms < 16) {
                const nextArgs = extraArgs ? [fn, 100, ...extraArgs] : [fn, 100];
                return origFn.apply(win, nextArgs);
            }
            if (!doc?.hidden && ms >= 0 && ms <= 250 && (!isInterval || ms >= 0)) {
                const wStore = { cid: null, dt: Date.now() };
                const run = () => {
                    try {
                        if (extraArgs) fn.apply(undefined, extraArgs);
                        else fn();
                    } catch (err) {
                        throw err;
                    }
                };
                const handler = () => {
                    if (!isShortsActive()) {
                        wStore.dt = Date.now();
                        run();
                        return;
                    }
                    const now = Date.now();
                    if (now - lastTimeupdateAt < 800 && now - wStore.dt < 800) {
                        const cid = wStore.cid;
                        if (cid !== null) pendingSet.add(cid);
                        scheduleRafGate(() => {
                            if (cid !== null && !pendingSet.delete(cid)) return;
                            wStore.dt = Date.now();
                            run();
                        });
                        return;
                    }
                    wStore.dt = now;
                    run();
                };
                wStore.cid = origFn.call(win, handler, delay);
                return wStore.cid;
            }
            return origFn.apply(this, arguments);
        };
        try {
            wrapped.toString = origFn.toString.bind(origFn);
        } catch {}
        return wrapped;
    };

    const wrapClear = origClear => {
        if (!origClear) return null;
        const wrapped = function (cid) {
            if (cid !== undefined && cid !== null) {
                if (pendingSet.delete(cid)) return;
            }
            return origClear.apply(this, arguments);
        };
        try {
            wrapped.toString = origClear.toString.bind(origClear);
        } catch {}
        return wrapped;
    };

    win.setTimeout = wrapTimer(origSetTimeout, false);
    win.setInterval = wrapTimer(origSetInterval, true);
    if (origClearTimeout) win.clearTimeout = wrapClear(origClearTimeout);
    if (origClearInterval) win.clearInterval = wrapClear(origClearInterval);
    win.__supratubeShortsCpuTamer = true;
    return true;
}

export function injectShortsBoostStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || doc.getElementById?.(SHORTS_BOOST_CSS_ID)) return false;
    const target = doc.head || doc.documentElement;
    if (!target || typeof doc.createElement !== 'function') return false;
    const style = doc.createElement('style');
    style.id = SHORTS_BOOST_CSS_ID;
    style.textContent = SHORTS_BOOST_CSS;
    target.appendChild?.(style);
    return true;
}

export function reclaimOffscreenShorts(doc = typeof document !== 'undefined' ? document : null, { maxDistance = 2 } = {}) {
    if (!doc?.querySelectorAll) return { total: 0, hidden: 0, paused: 0 };
    const reels = doc.querySelectorAll('ytd-reel-video-renderer');
    const total = reels?.length || 0;
    if (!total) return { total: 0, hidden: 0, paused: 0 };

    let activeIdx = -1;
    for (let i = 0; i < total; i++) {
        if (reels[i]?.hasAttribute?.('is-active')) {
            activeIdx = i;
            break;
        }
    }
    if (activeIdx < 0) return { total, hidden: 0, paused: 0 };

    let hidden = 0;
    let paused = 0;
    for (let i = 0; i < total; i++) {
        const el = reels[i];
        if (!el) continue;
        const dist = Math.abs(i - activeIdx);
        if (dist > maxDistance) {
            if (el.style) el.style.visibility = 'hidden';
            if (el.dataset) el.dataset.stReclaimed = '1';
            hidden++;
        } else if (el.dataset?.stReclaimed === '1') {
            if (el.style) el.style.visibility = '';
            delete el.dataset.stReclaimed;
        }
        if (i !== activeIdx && typeof el.querySelectorAll === 'function') {
            const videos = el.querySelectorAll('video') || [];
            for (let j = 0; j < videos.length; j++) {
                const v = videos[j];
                if (!v || v.closest?.('#shorts-player')) continue;
                if (!v.paused) {
                    try {
                        v.pause?.();
                        paused++;
                    } catch {}
                }
            }
        }
    }
    return { total, hidden, paused };
}

export function restoreReclaimedShorts(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc?.querySelectorAll) return 0;
    const nodes = doc.querySelectorAll('[data-st-reclaimed="1"]') || [];
    let restored = 0;
    for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!el) continue;
        if (el.style) el.style.visibility = '';
        if (el.dataset) delete el.dataset.stReclaimed;
        restored++;
    }
    return restored;
}

export function createShortsBoostController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null
} = {}) {
    let lastReclaimAt = 0;
    let enabledFlag = true;

    const disableUi = () => {
        try {
            if (doc?.documentElement?.dataset) {
                delete doc.documentElement.dataset.supratubeShortsBoost;
            }
        } catch {}
        restoreReclaimedShorts(doc);
    };

    return {
        tick({ enabled = true, pathname = '', force = false } = {}) {
            enabledFlag = enabled !== false;
            const curPath = String(pathname || win?.location?.pathname || '');
            const isShorts = curPath.startsWith('/shorts/');
            if (!enabledFlag || !isShorts) {
                disableUi();
                return false;
            }
            try {
                if (doc?.documentElement?.dataset) {
                    doc.documentElement.dataset.supratubeShortsBoost = '1';
                }
            } catch {}
            injectShortsBoostStyles(doc);
            applyShortsExperimentFlags(win);
            installPolymerMemoryFix(win);
            installShortsCpuTamer({ win, doc, isEnabled: () => enabledFlag });
            const now = Date.now();
            if (force || now - lastReclaimAt >= 2500) {
                lastReclaimAt = now;
                reclaimOffscreenShorts(doc);
            }
            return true;
        },
        destroy() {
            enabledFlag = false;
            disableUi();
        }
    };
}
