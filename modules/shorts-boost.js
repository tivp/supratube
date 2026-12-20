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
    enable_cinematic_blur_desktop_loading: false,
    kevlar_refresh_on_theme_change: false,
    web_enable_ab_rsp_cl: false,
    web_ensure_monotonic_history_timestamps: true,
    live_chat_web_debounce_context_menu_requests: false
});

const PROTECTED_SPA_TAGS = new Set([
    'ytd-app',
    'ytd-page-manager',
    'ytd-watch-flexy',
    'ytd-watch-grid',
    'ytd-player',
    'ytd-watch-metadata',
    'ytd-shorts'
]);

const LEAK_DETACHED_TAGS = new Set([
    'ytd-reel-video-renderer',
    'ytd-rich-item-renderer',
    'ytd-comment-thread-renderer',
    'ytd-compact-video-renderer',
    'ytd-video-renderer'
]);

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
    html[data-supratube-shorts-boost="1"],
    html[data-supratube-shorts-boost="1"] ytd-shorts,
    html[data-supratube-shorts-boost="1"] #shorts-container,
    html[data-supratube-shorts-boost="1"] #shorts-inner-container {
        scroll-behavior: auto !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer[is-active] #player-container {
        will-change: transform;
        backface-visibility: hidden;
    }
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer:not([is-active]) {
        content-visibility: auto !important;
        contain: layout style paint !important;
        contain-intrinsic-size: 1px 100vh !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer:not([is-active]) * {
        animation: none !important;
        transition: none !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-shorts *,
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer * {
        animation-duration: 0.001ms !important;
        transition-duration: 0.001ms !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-shorts video,
    html[data-supratube-shorts-boost="1"] #shorts-player,
    html[data-supratube-shorts-boost="1"] .supratube-caption-overlay {
        animation-duration: initial !important;
        transition-duration: initial !important;
    }
    html[data-supratube-shorts-boost="1"] ytd-shorts #cinematics,
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer #cinematics,
    html[data-supratube-shorts-boost="1"] #cinematics.ytd-shorts,
    html[data-supratube-shorts-boost="1"] #ambient-container,
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer .ytp-gradient-top,
    html[data-supratube-shorts-boost="1"] ytd-reel-video-renderer .ytp-gradient-bottom,
    html[data-supratube-shorts-boost="1"] ytd-shorts .yt-spec-touch-feedback-shape {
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

const AV1_CODEC_RE = /\bav01\b|av01\./i;

export function installShortsFastCodec({
    win = typeof window !== 'undefined' ? window : null,
    isEnabled,
    isPlatformEnabled
} = {}) {
    if (!win) return false;
    if (typeof isEnabled === 'function') {
        win.__supratubeShortsBoostEnabled = isEnabled;
    } else if (typeof win.__supratubeShortsBoostEnabled !== 'function') {
        win.__supratubeShortsBoostEnabled = () => false;
    }
    if (typeof isPlatformEnabled === 'function') {
        win.__supratubePlatformLiteEnabled = isPlatformEnabled;
    } else if (typeof win.__supratubePlatformLiteEnabled !== 'function') {
        win.__supratubePlatformLiteEnabled = () => false;
    }
    if (win.__supratubeShortsCodecFast) return false;

    const shouldDropAv1 = type => {
        try {
            if (!AV1_CODEC_RE.test(String(type || ''))) return false;
            if (win.__supratubePlatformLiteEnabled?.()) return true;
            return String(win.location?.pathname || '').startsWith('/shorts/') && Boolean(win.__supratubeShortsBoostEnabled?.());
        } catch {
            return false;
        }
    };

    let patched = false;
    try {
        const ms = win.MediaSource;
        if (ms && typeof ms.isTypeSupported === 'function' && !ms.isTypeSupported.__supratubeAv1Guard) {
            const origIsType = ms.isTypeSupported.bind(ms);
            const wrappedIsType = function (type) {
                if (shouldDropAv1(type)) return false;
                return origIsType(type);
            };
            wrappedIsType.__supratubeAv1Guard = true;
            ms.isTypeSupported = wrappedIsType;
            patched = true;
        }
    } catch {}

    try {
        const proto = win.HTMLMediaElement?.prototype;
        if (proto && typeof proto.canPlayType === 'function' && !proto.canPlayType.__supratubeAv1Guard) {
            const origCanPlay = proto.canPlayType;
            const wrappedCanPlay = function (type) {
                if (shouldDropAv1(type)) return '';
                return origCanPlay.apply(this, arguments);
            };
            wrappedCanPlay.__supratubeAv1Guard = true;
            proto.canPlayType = wrappedCanPlay;
            patched = true;
        }
    } catch {}

    if (patched) win.__supratubeShortsCodecFast = true;
    return patched;
}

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
                if (val === undefined) return undefined;
                if (val === 0) return false;
                const tag = String(this.nodeName || '').toLowerCase();
                if (PROTECTED_SPA_TAGS.has(tag)) return val;
                if (val && LEAK_DETACHED_TAGS.has(tag) && !this.isConnected && !this.classList?.contains?.('style-scope')) {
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
    isEnabled,
    isWatchEnabled
} = {}) {
    if (!win || typeof win.setTimeout !== 'function' || typeof win.setInterval !== 'function') {
        return false;
    }
    if (typeof isEnabled === 'function') {
        win.__supratubeShortsBoostEnabled = isEnabled;
    } else if (typeof win.__supratubeShortsBoostEnabled !== 'function') {
        win.__supratubeShortsBoostEnabled = () => false;
    }
    if (typeof isWatchEnabled === 'function') {
        win.__supratubeWatchBoostEnabled = isWatchEnabled;
    } else if (typeof win.__supratubeWatchBoostEnabled !== 'function') {
        win.__supratubeWatchBoostEnabled = () => false;
    }
    if (win.__supratubeShortsCpuTamer) return false;

    const origSetTimeout = win.setTimeout;
    const origSetInterval = win.setInterval;
    const origClearTimeout = typeof win.clearTimeout === 'function' ? win.clearTimeout : null;
    const origClearInterval = typeof win.clearInterval === 'function' ? win.clearInterval : null;
    const origRaf = typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null;

    let navGraceUntil = 0;
    let lastTimeupdateAt = 0;
    const markSpaNav = () => {
        navGraceUntil = Date.now() + 3200;
        lastTimeupdateAt = 0;
    };
    try {
        win.addEventListener?.('yt-navigate-start', markSpaNav, { passive: true });
        win.addEventListener?.('yt-navigate-finish', markSpaNav, { passive: true });
        win.addEventListener?.('yt-page-data-updated', markSpaNav, { passive: true });
        win.addEventListener?.('popstate', markSpaNav, { passive: true });
        doc?.addEventListener?.('yt-navigate-start', markSpaNav, { passive: true });
        doc?.addEventListener?.('yt-navigate-finish', markSpaNav, { passive: true });
        doc?.addEventListener?.('click', ev => {
            const link = ev?.target?.closest?.('a[href*="/watch"], a[href*="/shorts/"]');
            if (link) markSpaNav();
        }, { capture: true, passive: true });
    } catch {}

    const isTamerActive = () => {
        try {
            if (Date.now() < navGraceUntil) return false;
            const path = String(win.location?.pathname || '');
            if (path.startsWith('/shorts/')) return Boolean(win.__supratubeShortsBoostEnabled?.());
            return Boolean(win.__supratubeWatchBoostEnabled?.());
        } catch {
            return false;
        }
    };

    try {
        doc?.addEventListener?.('timeupdate', () => {
            if (isTamerActive()) lastTimeupdateAt = Date.now();
        }, { capture: true, passive: true });
    } catch {}

    let pendingRaf = null;
    let rafWaiters = [];
    let rafScheduledAt = 0;
    let watchdogId = null;
    let frameTick = 0;
    const pendingSet = new Set();

    const stopWatchdog = () => {
        if (watchdogId !== null) {
            try { origClearInterval?.call(win, watchdogId); } catch {}
            watchdogId = null;
        }
    };

    const flushRafWaiters = () => {
        pendingRaf = null;
        rafScheduledAt = 0;
        frameTick = (frameTick + 1) & 0x3fffffff;
        if (!rafWaiters.length) {
            stopWatchdog();
            return;
        }
        const batch = rafWaiters;
        rafWaiters = [];
        for (let i = 0; i < batch.length; i++) {
            try { batch[i](); } catch {}
        }
        if (!rafWaiters.length && pendingRaf === null) {
            stopWatchdog();
        }
    };

    const ensureWatchdog = () => {
        if (watchdogId !== null || typeof origSetInterval !== 'function') return;
        watchdogId = origSetInterval.call(win, () => {
            if (pendingRaf !== null && rafScheduledAt > 0 && Date.now() - rafScheduledAt >= 120) {
                flushRafWaiters();
            } else if (pendingRaf === null && !rafWaiters.length) {
                stopWatchdog();
            }
        }, 125);
    };

    const scheduleRafGate = cb => {
        rafWaiters.push(cb);
        if (pendingRaf !== null) return;
        rafScheduledAt = Date.now();
        if (origRaf) {
            pendingRaf = origRaf(flushRafWaiters);
            ensureWatchdog();
        } else {
            pendingRaf = origSetTimeout.call(win, flushRafWaiters, 16);
        }
    };

    const wrapTimer = (origFn, isInterval) => {
        const wrapped = function (fn, delay) {
            const extraArgs = arguments.length > 2 ? Array.prototype.slice.call(arguments, 2) : null;
            const ms = Number(delay) || 0;
            if (typeof fn !== 'function' || ms === 17000 || !isTamerActive()) {
                return origFn.apply(this, arguments);
            }
            if (doc?.hidden && ms > 0 && ms < 16) {
                const nextArgs = extraArgs ? [fn, 100, ...extraArgs] : [fn, 100];
                return origFn.apply(win, nextArgs);
            }
            if (!doc?.hidden && ms >= 0 && ms <= 250 && (!isInterval || ms >= 0)) {
                const wStore = { cid: null, dt: Date.now(), lastExecution: -1 };
                const run = () => {
                    try {
                        if (extraArgs) fn.apply(undefined, extraArgs);
                        else fn();
                    } catch (err) {
                        throw err;
                    }
                };
                const handler = () => {
                    if (!isTamerActive()) {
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
                            if (wStore.lastExecution === frameTick) return;
                            wStore.lastExecution = frameTick;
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
                pendingSet.delete(cid);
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

export function reclaimOffscreenShorts(doc = typeof document !== 'undefined' ? document : null, { maxDistance = 1 } = {}) {
    if (!doc?.querySelectorAll) return { total: 0, hidden: 0, paused: 0, evicted: 0 };
    const reels = doc.querySelectorAll('ytd-reel-video-renderer');
    const total = reels?.length || 0;
    if (!total) return { total: 0, hidden: 0, paused: 0, evicted: 0 };

    let activeIdx = -1;
    for (let i = 0; i < total; i++) {
        if (reels[i]?.hasAttribute?.('is-active')) {
            activeIdx = i;
            break;
        }
    }
    if (activeIdx < 0) return { total, hidden: 0, paused: 0, evicted: 0 };

    let hidden = 0;
    let paused = 0;
    let evicted = 0;
    for (let i = 0; i < total; i++) {
        const el = reels[i];
        if (!el) continue;
        const dist = Math.abs(i - activeIdx);
        if (dist > maxDistance) {
            if (el.style) el.style.visibility = 'hidden';
            if (el.dataset) el.dataset.stReclaimed = '1';
            hidden++;
            if (typeof el.querySelectorAll === 'function') {
                const imgs = el.querySelectorAll('img') || [];
                for (let k = 0; k < imgs.length; k++) {
                    const img = imgs[k];
                    if (!img) continue;
                    try {
                        img.decoding = 'async';
                        img.loading = 'lazy';
                    } catch {}
                }
            }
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
                if (dist > maxDistance + 1) {
                    const curSrc = v.getAttribute?.('src') || v.src || '';
                    if (curSrc) {
                        try {
                            v.removeAttribute?.('src');
                            v.load?.();
                            evicted++;
                        } catch {}
                    }
                }
            }
        }
    }
    return { total, hidden, paused, evicted };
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
            installShortsFastCodec({ win, isEnabled: () => enabledFlag });
            installShortsCpuTamer({ win, doc, isEnabled: () => enabledFlag });
            const now = Date.now();
            if (force || now - lastReclaimAt >= 1500) {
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

// --- Modo ligero para videos tradicionales (/watch y feed) ---
const WATCH_BOOST_CSS_ID = 'supratube-watch-boost-css';
const WATCH_BOOST_CSS = `
    html[data-supratube-watch-boost="1"] #cinematics.ytd-watch-flexy,
    html[data-supratube-watch-boost="1"] ytd-watch-flexy #cinematics,
    html[data-supratube-watch-boost="1"] #cinematics-container {
        display: none !important;
    }
    html[data-supratube-watch-boost="1"] #frosted-glass.ytd-app,
    html[data-supratube-watch-boost="1"] #frosted-glass.with-chipbar.ytd-app,
    html[data-supratube-watch-boost="1"] #background.ytd-masthead,
    html[data-supratube-watch-boost="1"] ytd-guide-renderer,
    html[data-supratube-watch-boost="1"] ytd-mini-guide-renderer,
    html[data-supratube-watch-boost="1"] ytd-playlist-panel-renderer#playlist,
    html[data-supratube-watch-boost="1"] .ytp-delhi-modern .ytp-popup {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
    }
    html[data-supratube-watch-boost="1"] ytd-comment-thread-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 110px !important;
    }
    html[data-supratube-watch-boost="1"] ytd-compact-video-renderer,
    html[data-supratube-watch-boost="1"] ytd-watch-next-secondary-results-renderer ytd-lockup-view-model,
    html[data-supratube-watch-boost="1"] ytd-rich-item-renderer,
    html[data-supratube-watch-boost="1"] ytd-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 104px !important;
    }
    html[data-supratube-watch-boost="1"] ytd-playlist-panel-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 64px !important;
    }
    html[data-supratube-watch-boost="1"] .ytd-ghost-grid-renderer,
    html[data-supratube-watch-boost="1"] #ghost-cards,
    html[data-supratube-watch-boost="1"] #ghost-comment-section,
    html[data-supratube-watch-boost="1"] #related-skeleton {
        display: none !important;
    }
    html[data-supratube-watch-boost="1"] ytd-watch-flexy tp-yt-paper-ripple,
    html[data-supratube-watch-boost="1"] ytd-watch-flexy .smartimation__border,
    html[data-supratube-watch-boost="1"] ytd-watch-flexy lottie-player {
        display: none !important;
        animation: none !important;
    }
`;

export function injectWatchBoostStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || doc.getElementById?.(WATCH_BOOST_CSS_ID)) return false;
    const target = doc.head || doc.documentElement;
    if (!target || typeof doc.createElement !== 'function') return false;
    const style = doc.createElement('style');
    style.id = WATCH_BOOST_CSS_ID;
    style.textContent = WATCH_BOOST_CSS;
    target.appendChild?.(style);
    return true;
}

export function installResourceLockRelease(win = typeof window !== 'undefined' ? window : null) {
    if (!win || win.__supratubeResourceLockFix) return false;
    let patched = false;
    try {
        const locks = win.navigator?.locks;
        if (locks && typeof locks.request === 'function') {
            locks.query = () => Promise.resolve({ held: [], pending: [] });
            locks.request = function (name, optsOrCb, maybeCb) {
                const cb = typeof optsOrCb === 'function' ? optsOrCb : maybeCb;
                const mode = (typeof optsOrCb === 'object' && optsOrCb?.mode) ? optsOrCb.mode : 'exclusive';
                if (typeof cb !== 'function') return Promise.resolve();
                return Promise.resolve().then(() => cb({ name: String(name || ''), mode }));
            };
            patched = true;
        }
    } catch {}

    try {
        const idb = win.indexedDB;
        if (idb && typeof idb.open === 'function' && !idb.open.__supratubeLockWrapped) {
            const origOpen = idb.open;
            const refs = [];
            let timerId = null;
            const toRef = db => (typeof WeakRef === 'function' ? new WeakRef(db) : { deref: () => db });
            const scheduleRelease = () => {
                if (timerId !== null && typeof win.clearTimeout === 'function') {
                    try { win.clearTimeout(timerId); } catch {}
                }
                const setT = typeof win.setTimeout === 'function' ? win.setTimeout : setTimeout;
                timerId = setT(() => {
                    timerId = null;
                    for (let i = refs.length - 1; i >= 0; i--) {
                        const db = refs[i]?.deref?.();
                        if (db && typeof db.close === 'function') {
                            try { db.close(); } catch {}
                        }
                    }
                    refs.length = 0;
                }, 18000);
            };
            const PROTECTED_IDB_RE = /ytidbmeta|player|watch|polymer|sw-cache/i;
            const wrappedOpen = function (name) {
                if (PROTECTED_IDB_RE.test(String(name || ''))) {
                    return origOpen.apply(this, arguments);
                }
                const req = origOpen.apply(this, arguments);
                try {
                    req?.addEventListener?.('success', ev => {
                        const db = ev?.target?.result || req?.result;
                        if (db && typeof db.close === 'function') {
                            refs.push(toRef(db));
                            scheduleRelease();
                        }
                    }, { once: true });
                } catch {}
                return req;
            };
            try {
                win.addEventListener?.('yt-navigate-start', () => {
                    if (timerId !== null) scheduleRelease();
                }, { passive: true });
            } catch {}
            wrappedOpen.__supratubeLockWrapped = true;
            try {
                idb.open = wrappedOpen;
                patched = true;
            } catch {
                try {
                    Object.defineProperty(Object.getPrototypeOf(idb), 'open', {
                        value: wrappedOpen,
                        configurable: true,
                        writable: true
                    });
                    patched = true;
                } catch {}
            }
        }
    } catch {}

    if (patched) win.__supratubeResourceLockFix = true;
    return patched;
}

export function reclaimWatchMedia(doc = typeof document !== 'undefined' ? document : null) {
    let paused = 0;
    let lcpTagged = false;
    if (!doc) return { paused, lcpTagged };
    try {
        const thumb = doc.querySelector?.('.ytp-cued-thumbnail-overlay-image');
        if (thumb && typeof thumb.setAttribute === 'function') {
            if (thumb.getAttribute?.('fetchpriority') !== 'high') {
                thumb.setAttribute('fetchpriority', 'high');
                thumb.setAttribute('loading', 'eager');
                lcpTagged = true;
            }
        }
    } catch {}
    try {
        const previews = doc.querySelectorAll?.('ytd-channel-video-player-renderer video, ytd-video-preview video') || [];
        for (let i = 0; i < previews.length; i++) {
            const v = previews[i];
            if (!v || v.closest?.('#movie_player')) continue;
            if (!v.paused) {
                try {
                    v.pause?.();
                    paused++;
                } catch {}
            }
        }
    } catch {}
    return { paused, lcpTagged };
}

export function createWatchBoostController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null
} = {}) {
    let lastReclaimAt = 0;
    let enabledFlag = true;

    const disableUi = () => {
        try {
            if (doc?.documentElement?.dataset) {
                delete doc.documentElement.dataset.supratubeWatchBoost;
            }
        } catch {}
    };

    return {
        tick({ enabled = true, pathname = '', force = false } = {}) {
            enabledFlag = enabled !== false;
            const curPath = String(pathname || win?.location?.pathname || '');
            const isShorts = curPath.startsWith('/shorts/');
            if (!enabledFlag || isShorts) {
                disableUi();
                return false;
            }
            try {
                if (doc?.documentElement?.dataset) {
                    doc.documentElement.dataset.supratubeWatchBoost = '1';
                }
            } catch {}
            injectWatchBoostStyles(doc);
            injectFastPreconnect(doc);
            applyShortsExperimentFlags(win);
            installPolymerMemoryFix(win);
            installResourceLockRelease(win);
            installShortsCpuTamer({ win, doc, isWatchEnabled: () => enabledFlag });
            const now = Date.now();
            if (force || now - lastReclaimAt >= 3000) {
                lastReclaimAt = now;
                reclaimWatchMedia(doc);
            }
            return true;
        },
        destroy() {
            enabledFlag = false;
            disableUi();
        }
    };
}

// --- Modo ligero para toda la plataforma YouTube ---
const PLATFORM_LITE_CSS_ID = 'supratube-platform-lite-css';
const PLATFORM_LITE_CSS = `
    html[data-supratube-platform-lite="1"] ytd-browse ytd-moving-thumbnail-renderer,
    html[data-supratube-platform-lite="1"] ytd-search ytd-moving-thumbnail-renderer,
    html[data-supratube-platform-lite="1"] ytd-browse .ytd-moving-thumbnail-renderer,
    html[data-supratube-platform-lite="1"] ytd-search .ytd-moving-thumbnail-renderer,
    html[data-supratube-platform-lite="1"] ytd-browse ytd-thumbnail-overlay-loading-preview-renderer,
    html[data-supratube-platform-lite="1"] ytd-search ytd-thumbnail-overlay-loading-preview-renderer,
    html[data-supratube-platform-lite="1"] ytd-browse ytd-video-preview,
    html[data-supratube-platform-lite="1"] ytd-search ytd-video-preview,
    html[data-supratube-platform-lite="1"] ytd-browse #video-preview-container,
    html[data-supratube-platform-lite="1"] ytd-search #video-preview-container,
    html[data-supratube-platform-lite="1"] ytd-channel-video-player-renderer,
    html[data-supratube-platform-lite="1"] #c4-player {
        display: none !important;
        pointer-events: none !important;
    }
    html[data-supratube-platform-lite="1"] ytd-app #masthead-container *,
    html[data-supratube-platform-lite="1"] ytd-browse *,
    html[data-supratube-platform-lite="1"] ytd-search *,
    html[data-supratube-platform-lite="1"] ytd-watch-flexy #below *,
    html[data-supratube-platform-lite="1"] ytd-watch-flexy #secondary * {
        box-shadow: none !important;
        text-shadow: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        animation: none !important;
        transition: none !important;
    }
    html[data-supratube-platform-lite="1"] tp-yt-paper-ripple,
    html[data-supratube-platform-lite="1"] .yt-spec-touch-feedback-shape,
    html[data-supratube-platform-lite="1"] lottie-player,
    html[data-supratube-platform-lite="1"] .smartimation__border {
        display: none !important;
        animation: none !important;
    }
    html[data-supratube-platform-lite="1"] ytd-rich-grid-row,
    html[data-supratube-platform-lite="1"] ytd-rich-section-renderer,
    html[data-supratube-platform-lite="1"] ytd-shelf-renderer,
    html[data-supratube-platform-lite="1"] ytd-item-section-renderer,
    html[data-supratube-platform-lite="1"] ytd-video-renderer,
    html[data-supratube-platform-lite="1"] ytd-channel-renderer,
    html[data-supratube-platform-lite="1"] ytd-grid-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 260px !important;
    }
    html[data-supratube-platform-lite="1"] yt-animated-rolling-number * {
        animation: none !important;
        transition: none !important;
    }
`;

export function isYouTubeTelemetryUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return false;
    const u = rawUrl[0] === '/' ? `https://www.youtube.com${rawUrl}` : rawUrl;
    if (u.includes('googleads') || u.includes('doubleclick.net') || u.includes('play.google.com/log')) return true;
    if (u.includes('youtube.com/pagead/') || u.includes('youtube.com/ptracking')) return true;
    if (u.includes('youtube.com/youtubei/v1/log_event')) return true;
    if (u.includes('youtube.com/api/stats/qoe') || u.includes('youtube.com/api/stats/ads')) return true;
    return false;
}

export function installTelemetrySilencer({
    win = typeof window !== 'undefined' ? window : null,
    isEnabled
} = {}) {
    if (!win) return false;
    if (typeof isEnabled === 'function') {
        win.__supratubeTelemetryEnabled = isEnabled;
    } else if (typeof win.__supratubeTelemetryEnabled !== 'function') {
        win.__supratubeTelemetryEnabled = () => Boolean(win.__supratubePlatformLiteEnabled?.());
    }
    if (win.__supratubeTelemetrySilencer) return false;

    const isOn = () => {
        try { return Boolean(win.__supratubeTelemetryEnabled?.()); } catch { return false; }
    };

    let patched = false;
    try {
        const nav = win.navigator;
        if (nav && typeof nav.sendBeacon === 'function' && !nav.sendBeacon.__supratubeTelGuard) {
            const origBeacon = nav.sendBeacon.bind(nav);
            const wrappedBeacon = function (url) {
                if (isOn() && isYouTubeTelemetryUrl(String(url || ''))) return true;
                return origBeacon.apply(nav, arguments);
            };
            wrappedBeacon.__supratubeTelGuard = true;
            nav.sendBeacon = wrappedBeacon;
            patched = true;
        }
    } catch {}

    try {
        const xhrProto = win.XMLHttpRequest?.prototype;
        if (xhrProto && typeof xhrProto.open === 'function' && !xhrProto.open.__supratubeTelGuard) {
            const origOpen = xhrProto.open;
            const wrappedOpen = function (method, url) {
                this.__stSkipTelemetry = isOn() && isYouTubeTelemetryUrl(String(url || ''));
                return origOpen.apply(this, arguments);
            };
            wrappedOpen.__supratubeTelGuard = true;
            xhrProto.open = wrappedOpen;
            patched = true;
        }
        if (xhrProto && typeof xhrProto.send === 'function' && !xhrProto.send.__supratubeTelSendGuard) {
            const origSend = xhrProto.send;
            const wrappedSend = function () {
                if (this.__stSkipTelemetry) {
                    const self = this;
                    try {
                        Object.defineProperties(self, {
                            readyState: { value: 4, configurable: true },
                            status: { value: 200, configurable: true },
                            statusText: { value: 'OK', configurable: true },
                            response: { value: '', configurable: true },
                            responseText: { value: '', configurable: true }
                        });
                    } catch {}
                    Promise.resolve().then(() => {
                        for (const evType of ['readystatechange', 'load', 'loadend']) {
                            try {
                                const ev = typeof win.Event === 'function' ? new win.Event(evType) : { type: evType };
                                if (typeof self.dispatchEvent === 'function') self.dispatchEvent(ev);
                                else if (typeof self[`on${evType}`] === 'function') self[`on${evType}`](ev);
                            } catch {}
                        }
                    });
                    return;
                }
                return origSend.apply(this, arguments);
            };
            wrappedSend.__supratubeTelSendGuard = true;
            xhrProto.send = wrappedSend;
            patched = true;
        }
    } catch {}

    try {
        if (typeof win.fetch === 'function' && !win.fetch.__supratubeTelGuard) {
            const origFetch = win.fetch.bind(win);
            const wrappedFetch = function (input) {
                try {
                    const url = typeof input === 'string' ? input : (input?.url || '');
                    if (isOn() && isYouTubeTelemetryUrl(String(url || ''))) {
                        const emptyResp = typeof win.Response === 'function'
                            ? new win.Response('', { status: 204 })
                            : { ok: true, status: 204, text: async () => '', json: async () => ({}) };
                        return Promise.resolve(emptyResp);
                    }
                } catch {}
                return origFetch.apply(win, arguments);
            };
            wrappedFetch.__supratubeTelGuard = true;
            win.fetch = wrappedFetch;
            patched = true;
        }
    } catch {}

    if (patched) win.__supratubeTelemetrySilencer = true;
    return patched;
}

export function installComputedStyleCache({
    win = typeof window !== 'undefined' ? window : null,
    isEnabled
} = {}) {
    if (!win || typeof win.getComputedStyle !== 'function') return false;
    if (typeof isEnabled === 'function') {
        win.__supratubeComputedStyleEnabled = isEnabled;
    } else if (typeof win.__supratubeComputedStyleEnabled !== 'function') {
        win.__supratubeComputedStyleEnabled = () => Boolean(win.__supratubePlatformLiteEnabled?.());
    }
    if (win.__supratubeComputedStyleCache) return false;

    const origGcs = win.getComputedStyle.bind(win);
    const wm = new WeakMap();
    const isOn = () => {
        try { return Boolean(win.__supratubeComputedStyleEnabled?.()); } catch { return false; }
    };

    const wrappedGcs = function (elem, pseudo) {
        const ElCtor = win.Element || (typeof Element !== 'undefined' ? Element : null);
        if (
            !isOn() ||
            !elem ||
            typeof elem !== 'object' ||
            elem.isConnected === false ||
            (ElCtor && !(elem instanceof ElCtor)) ||
            pseudo ||
            arguments.length > 2
        ) {
            return origGcs.apply(win, arguments);
        }
        let cs = wm.get(elem);
        if (!cs) {
            cs = origGcs(elem);
            wm.set(elem, cs);
        }
        return cs;
    };
    wrappedGcs.__supratubeGcsCache = true;
    win.getComputedStyle = wrappedGcs;
    win.__supratubeComputedStyleCache = true;
    return true;
}

export function installStartupIdleDeferrer({
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    isEnabled
} = {}) {
    if (!win || typeof win.requestIdleCallback !== 'function') return false;
    if (typeof isEnabled === 'function') {
        win.__supratubeIdleDeferEnabled = isEnabled;
    } else if (typeof win.__supratubeIdleDeferEnabled !== 'function') {
        win.__supratubeIdleDeferEnabled = () => Boolean(win.__supratubePlatformLiteEnabled?.());
    }
    if (win.__supratubeIdleDefer) return false;

    const origRic = win.requestIdleCallback.bind(win);
    const isOn = () => {
        try { return Boolean(win.__supratubeIdleDeferEnabled?.()); } catch { return false; }
    };
    let queued = [];
    let flushArmed = false;
    let safetyTimer = null;

    const flushQueued = () => {
        if (safetyTimer !== null) {
            try { (win.clearTimeout || clearTimeout)(safetyTimer); } catch {}
            safetyTimer = null;
        }
        flushArmed = false;
        const batch = queued;
        queued = [];
        for (let i = 0; i < batch.length; i++) {
            const [cb, opts] = batch[i];
            try {
                if (opts !== undefined) origRic(cb, opts);
                else origRic(cb);
            } catch {}
        }
    };

    const wrappedRic = function (cb, opts) {
        if (typeof cb !== 'function' || !isOn() || !doc || doc.readyState !== 'loading') {
            return origRic.apply(win, arguments);
        }
        queued.push([cb, opts]);
        if (!flushArmed) {
            flushArmed = true;
            doc.addEventListener?.('DOMContentLoaded', flushQueued, { once: true });
            const setT = typeof win.setTimeout === 'function' ? win.setTimeout : setTimeout;
            safetyTimer = setT(flushQueued, 2500);
        }
        return 0;
    };
    wrappedRic.__supratubeIdleDefer = true;
    win.requestIdleCallback = wrappedRic;
    win.__supratubeIdleDefer = true;
    return true;
}

export function reclaimPlatformMedia(doc = typeof document !== 'undefined' ? document : null) {
    let tagged = 0;
    if (!doc?.querySelectorAll) return { tagged };
    try {
        const imgs = doc.querySelectorAll('ytd-browse img, ytd-search img, ytd-watch-next-secondary-results-renderer img, ytd-comments img') || [];
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            if (!img) continue;
            if (img.closest?.('#movie_player, #shorts-player') || img.classList?.contains?.('ytp-cued-thumbnail-overlay-image')) {
                continue;
            }
            let changed = false;
            try {
                if (img.decoding !== 'async') { img.decoding = 'async'; changed = true; }
                if (img.loading !== 'lazy') { img.loading = 'lazy'; changed = true; }
            } catch {}
            if (changed) tagged++;
        }
    } catch {}
    return { tagged };
}

export function injectPlatformLiteStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || doc.getElementById?.(PLATFORM_LITE_CSS_ID)) return false;
    const target = doc.head || doc.documentElement;
    if (!target || typeof doc.createElement !== 'function') return false;
    const style = doc.createElement('style');
    style.id = PLATFORM_LITE_CSS_ID;
    style.textContent = PLATFORM_LITE_CSS;
    target.appendChild?.(style);
    return true;
}

export function installServiceWorkerNeutralizer(win = typeof window !== 'undefined' ? window : null) {
    if (!win || win.__supratubeSwNeutralized) return false;
    const sw = win.navigator?.serviceWorker;
    if (!sw) return false;
    const isYtSw = url => String(url || '').endsWith('/sw.js');
    let patched = false;
    try {
        if (typeof sw.register === 'function' && !sw.register.__supratubeSwGuard) {
            const origReg = sw.register.bind(sw);
            const wrappedReg = function (url) {
                if (isYtSw(url)) {
                    return Promise.reject(new TypeError('ServiceWorker disabled by SupraTube platformLite'));
                }
                return origReg.apply(this, arguments);
            };
            wrappedReg.__supratubeSwGuard = true;
            sw.register = wrappedReg;
            patched = true;
        }
    } catch {}
    try {
        if (typeof sw.getRegistrations === 'function') {
            sw.getRegistrations().then(regs => {
                if (!Array.isArray(regs)) return;
                for (let i = 0; i < regs.length; i++) {
                    const reg = regs[i];
                    const u = reg?.active?.scriptURL || reg?.installing?.scriptURL || reg?.waiting?.scriptURL || '';
                    if (isYtSw(u)) {
                        try { reg.unregister?.()?.catch?.(() => {}); } catch {}
                    }
                }
            }).catch(() => {});
            patched = true;
        }
    } catch {}
    if (patched) win.__supratubeSwNeutralized = true;
    return patched;
}

export function injectFastPreconnect(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc?.head || typeof doc.createElement !== 'function') return 0;
    const origins = ['https://i.ytimg.com', 'https://yt3.ggpht.com'];
    let added = 0;
    for (let i = 0; i < origins.length; i++) {
        const href = origins[i];
        try {
            if (doc.querySelector?.(`link[data-supratube-preconnect="1"][href="${href}"]`)) continue;
            const link = doc.createElement('link');
            link.rel = 'preconnect';
            link.href = href;
            link.crossOrigin = 'anonymous';
            link.setAttribute?.('data-supratube-preconnect', '1');
            doc.head.appendChild?.(link);
            added++;
        } catch {}
    }
    return added;
}

export function ensureWatchPlayerReady({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    videoId = ''
} = {}) {
    const vid = String(videoId || '').trim();
    if (!doc || !win || !vid) return () => {};

    const guard = win.__supratubeSpaWatchGuard || (win.__supratubeSpaWatchGuard = {
        kickedVids: new Set(),
        timers: [],
        activeVid: '',
        cancelAll: () => {}
    });
    if (guard.activeVid === vid && guard.timers.length > 0) {
        return guard.cancelAll;
    }
    for (let i = 0; i < guard.timers.length; i++) {
        try { (win.clearTimeout || clearTimeout)(guard.timers[i]); } catch {}
    }
    guard.timers.length = 0;
    guard.activeVid = vid;

    let canceled = false;
    const setT = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
    const clearT = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;

    const getUrlVid = () => {
        try {
            const href = String(win.location?.href || '');
            const m = href.match(/[?&]v=([^&#]{11})/);
            return m ? m[1] : '';
        } catch {
            return '';
        }
    };

    const findVisibleWatchPlayer = () => {
        const p1 = doc.querySelector?.('ytd-watch-flexy:not([hidden]) #movie_player');
        if (p1 && p1.isConnected !== false) return p1;
        const p2 = doc.getElementById?.('movie_player');
        if (p2 && p2.isConnected !== false && !p2.hidden && !p2.closest?.('[hidden]')) return p2;
        return null;
    };

    const cancelAll = () => {
        canceled = true;
        for (let i = 0; i < guard.timers.length; i++) {
            try { clearT(guard.timers[i]); } catch {}
        }
        guard.timers.length = 0;
        if (guard.activeVid === vid) guard.activeVid = '';
    };
    guard.cancelAll = cancelAll;

    const runCheck = stageMs => {
        if (canceled || doc.hidden) return;
        const path = String(win.location?.pathname || '');
        if (!path.startsWith('/watch')) return;
        const curVid = getUrlVid();
        if (curVid && !vid.startsWith(curVid) && !curVid.startsWith(vid)) return;

        const player = findVisibleWatchPlayer();
        const video = player?.querySelector?.('video') || null;
        const playerVid = player?.getVideoData?.()?.video_id || '';
        const hasErrorUi = Boolean(
            doc.querySelector?.('yt-playability-error-supported-renderers#error-screen, #movie_player > .ytp-error') ||
            player?.querySelector?.('.ytp-error, yt-playability-error-supported-renderers')
        );
        if (hasErrorUi) {
            cancelAll();
            return;
        }

        const hasControls = Boolean(player?.querySelector?.('.ytp-chrome-bottom'));
        const hasCuedThumb = Boolean(hasControls && player?.querySelector?.('.ytp-cued-thumbnail-overlay-image'));
        const videoWidth = Number(video?.videoWidth) || 0;
        const isLoaded = Boolean(
            player && video &&
            (!playerVid || playerVid === vid) &&
            (
                video.readyState >= 2 ||
                video.currentTime > 0 ||
                videoWidth > 0 ||
                (hasCuedThumb && player.classList?.contains?.('unstarted-mode'))
            )
        );
        if (isLoaded) {
            cancelAll();
            return;
        }

        const isMissingOrCollapsed = !player || !video || (typeof player.clientHeight === 'number' && player.clientHeight === 0);
        const isEmptyBlackPlayer = Boolean(
            player && video &&
            video.readyState === 0 &&
            !video.currentSrc &&
            !video.src &&
            videoWidth === 0
        );
        const isStalePlayer = Boolean(player && playerVid && playerVid !== vid);
        const isUnmountedShell = Boolean(
            player && !hasControls &&
            (!video || (video.readyState === 0 && videoWidth === 0))
        );
        const isBlankOrStuck = isMissingOrCollapsed || isEmptyBlackPlayer || isStalePlayer || isUnmountedShell;

        const kickPlayer = () => {
            let kicked = false;
            if (player && typeof player.loadVideoById === 'function') {
                try { player.loadVideoById(vid); kicked = true; } catch {}
                try { player.playVideo?.(); } catch {}
            }
            if (!kicked) {
                try {
                    const ytdPlayer = doc.querySelector?.('ytd-watch-flexy:not([hidden]) ytd-player, ytd-player');
                    const inner = ytdPlayer?.getPlayer?.() || ytdPlayer?.player_ || null;
                    if (typeof inner?.loadVideoById === 'function') {
                        inner.loadVideoById(vid);
                        inner.playVideo?.();
                        kicked = true;
                    }
                } catch {}
            }
            return kicked;
        };

        if (stageMs <= 1400) {
            if (!guard.kickedVids.has(vid) && (isStalePlayer || isEmptyBlackPlayer || isUnmountedShell)) {
                guard.kickedVids.add(vid);
                kickPlayer();
            }
            return;
        }

        if (stageMs <= 2200) {
            if (isBlankOrStuck) {
                kickPlayer();
                try {
                    if (typeof win.Event === 'function') {
                        win.dispatchEvent?.(new win.Event('resize'));
                    }
                } catch {}
            }
            return;
        }

        if (isBlankOrStuck) {
            const shellLoaded = Boolean(doc.querySelector?.('ytd-watch-flexy:not([hidden]) h1, ytd-watch-flexy:not([hidden]) #secondary, #title h1'));
            if (!shellLoaded) return;
            const key = `st_spa_blank_${vid}`;
            let alreadyReloaded = false;
            try { alreadyReloaded = win.sessionStorage?.getItem?.(key) === '1'; } catch {}
            if (!alreadyReloaded) {
                try { win.sessionStorage?.setItem?.(key, '1'); } catch {}
                try {
                    if (typeof win.location?.replace === 'function') {
                        win.location.replace(win.location.href);
                    }
                } catch {}
            }
        }
    };

    const stages = [650, 1400, 2200, 3400];
    for (let i = 0; i < stages.length; i++) {
        const ms = stages[i];
        const tid = setT(() => runCheck(ms), ms);
        if (typeof tid?.unref === 'function') tid.unref();
        guard.timers.push(tid);
    }

    return cancelAll;
}

export function createPlatformLiteController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null
} = {}) {
    let enabledFlag = true;
    let lastMediaReclaimAt = 0;
    const disableUi = () => {
        try {
            if (doc?.documentElement?.dataset) {
                delete doc.documentElement.dataset.supratubePlatformLite;
            }
        } catch {}
    };
    return {
        tick({ enabled = true, force = false } = {}) {
            enabledFlag = enabled !== false;
            if (!enabledFlag) {
                disableUi();
                return false;
            }
            try {
                if (doc?.documentElement?.dataset) {
                    doc.documentElement.dataset.supratubePlatformLite = '1';
                }
            } catch {}
            injectPlatformLiteStyles(doc);
            injectFastPreconnect(doc);
            applyShortsExperimentFlags(win);
            installPolymerMemoryFix(win);
            installResourceLockRelease(win);
            installServiceWorkerNeutralizer(win);
            installShortsFastCodec({ win, isPlatformEnabled: () => enabledFlag });
            installShortsCpuTamer({ win, doc, isWatchEnabled: () => enabledFlag });
            installTelemetrySilencer({ win, isEnabled: () => enabledFlag });
            installComputedStyleCache({ win, isEnabled: () => enabledFlag });
            installStartupIdleDeferrer({ win, doc, isEnabled: () => enabledFlag });
            const now = Date.now();
            if (force || now - lastMediaReclaimAt >= 4000) {
                lastMediaReclaimAt = now;
                reclaimPlatformMedia(doc);
            }
            return true;
        },
        destroy() {
            enabledFlag = false;
            disableUi();
        }
    };
}
