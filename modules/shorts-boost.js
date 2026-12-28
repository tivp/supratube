// Núcleo unificado de optimización de YouTube (videos, Shorts y carga de la plataforma).

export const YT_OPT_FLAGS = Object.freeze({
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

const YT_OPT_CSS_ID = 'supratube-yt-opt-css';
const YT_OPT_CSS = `
    html[data-supratube-yt-opt="1"] ytd-shorts,
    html[data-supratube-yt-opt="1"] #shorts-container {
        overscroll-behavior-y: contain;
    }
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer[is-active] #player-container {
        backface-visibility: hidden;
    }
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer[data-st-reclaimed="1"] * {
        animation: none !important;
        transition: none !important;
    }
    html[data-supratube-yt-opt="1"] #cinematics,
    html[data-supratube-yt-opt="1"] #cinematics-container,
    html[data-supratube-yt-opt="1"] #ambient-container,
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer .ytp-gradient-top,
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer .ytp-gradient-bottom {
        display: none !important;
    }
    html[data-supratube-yt-opt="1"] #frosted-glass.ytd-app,
    html[data-supratube-yt-opt="1"] #background.ytd-masthead,
    html[data-supratube-yt-opt="1"] ytd-guide-renderer,
    html[data-supratube-yt-opt="1"] ytd-mini-guide-renderer,
    html[data-supratube-yt-opt="1"] ytd-playlist-panel-renderer#playlist,
    html[data-supratube-yt-opt="1"] .ytp-delhi-modern .ytp-popup {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
    }
    html[data-supratube-yt-opt="1"] .ytp-contextmenu,
    html[data-supratube-yt-opt="1"] .ytp-settings-menu {
        will-change: auto !important;
    }
    html[data-supratube-yt-opt="1"] ytd-browse ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-search ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-browse .ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-search .ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-browse ytd-thumbnail-overlay-loading-preview-renderer,
    html[data-supratube-yt-opt="1"] ytd-search ytd-thumbnail-overlay-loading-preview-renderer,
    html[data-supratube-yt-opt="1"] ytd-browse ytd-video-preview,
    html[data-supratube-yt-opt="1"] ytd-search ytd-video-preview,
    html[data-supratube-yt-opt="1"] ytd-browse #video-preview-container,
    html[data-supratube-yt-opt="1"] ytd-search #video-preview-container,
    html[data-supratube-yt-opt="1"] ytd-channel-video-player-renderer,
    html[data-supratube-yt-opt="1"] #c4-player {
        display: none !important;
        pointer-events: none !important;
    }
    html[data-supratube-yt-opt="1"] tp-yt-paper-ripple,
    html[data-supratube-yt-opt="1"] .yt-spec-touch-feedback-shape,
    html[data-supratube-yt-opt="1"] lottie-player,
    html[data-supratube-yt-opt="1"] .smartimation__border,
    html[data-supratube-yt-opt="1"] .ytd-ghost-grid-renderer,
    html[data-supratube-yt-opt="1"] #ghost-cards,
    html[data-supratube-yt-opt="1"] #ghost-comment-section,
    html[data-supratube-yt-opt="1"] #related-skeleton {
        display: none !important;
        animation: none !important;
    }
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] yt-animated-rolling-number *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-browse *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-search *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-watch-flexy #below *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-watch-flexy #secondary * {
        box-shadow: none !important;
        text-shadow: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        animation: none !important;
        transition: none !important;
    }
    html[data-supratube-yt-opt="1"] ytd-comment-thread-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 110px !important;
    }
    html[data-supratube-yt-opt="1"] ytd-compact-video-renderer,
    html[data-supratube-yt-opt="1"] ytd-watch-next-secondary-results-renderer ytd-lockup-view-model,
    html[data-supratube-yt-opt="1"] ytd-rich-item-renderer,
    html[data-supratube-yt-opt="1"] ytd-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 104px !important;
    }
    html[data-supratube-yt-opt="1"] ytd-playlist-panel-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 64px !important;
    }
    html[data-supratube-yt-opt="1"] ytd-rich-grid-row,
    html[data-supratube-yt-opt="1"] ytd-rich-section-renderer,
    html[data-supratube-yt-opt="1"] ytd-shelf-renderer,
    html[data-supratube-yt-opt="1"] ytd-item-section-renderer,
    html[data-supratube-yt-opt="1"] ytd-channel-renderer,
    html[data-supratube-yt-opt="1"] ytd-grid-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: 1px 260px !important;
    }
`;

const AV1_CODEC_RE = /\bav01\b|av01\./i;
export const AV1_HW_STORAGE_KEY = 'supratube_av1_hw';
const AV1_PROBE_CONFIG = Object.freeze({
    type: 'media-source',
    video: Object.freeze({
        contentType: 'video/mp4; codecs="av01.0.08M.08"',
        width: 1920,
        height: 1080,
        bitrate: 4000000,
        framerate: 30
    })
});

export function detectAv1HardwareSupport(win = typeof window !== 'undefined' ? window : null) {
    if (!win) return null;
    if (win.__supratubeAv1Hw === true || win.__supratubeAv1Hw === false) {
        return win.__supratubeAv1Hw;
    }
    try {
        const cached = win.localStorage?.getItem?.(AV1_HW_STORAGE_KEY);
        if (cached === '1') {
            win.__supratubeAv1Hw = true;
        } else if (cached === '0') {
            win.__supratubeAv1Hw = false;
        } else {
            win.__supratubeAv1Hw = null;
        }
    } catch {
        win.__supratubeAv1Hw = null;
    }

    const decodingInfo = win.navigator?.mediaCapabilities?.decodingInfo;
    if (typeof decodingInfo === 'function') {
        if (!win.__supratubeAv1HwProbed) {
            win.__supratubeAv1HwProbed = true;
            try {
                const res = decodingInfo.call(win.navigator.mediaCapabilities, AV1_PROBE_CONFIG);
                if (res && typeof res.then === 'function') {
                    res.then(info => {
                        const hw = Boolean(info && info.supported && info.powerEfficient);
                        win.__supratubeAv1Hw = hw;
                        try { win.localStorage?.setItem?.(AV1_HW_STORAGE_KEY, hw ? '1' : '0'); } catch {}
                    }).catch(() => {});
                }
            } catch {}
        }
    } else if (win.__supratubeAv1Hw !== true) {
        win.__supratubeAv1Hw = false;
    }
    return win.__supratubeAv1Hw;
}

export function resolveYtOptimizerEnabled(settings) {
    if (settings && typeof settings === 'object') {
        if (settings.enabled === false) return false;
        if ('ytOptimizer' in settings) return settings.ytOptimizer !== false;
        if (settings.platformLite === false && settings.shortsBoost === false && settings.watchBoost === false) {
            return false;
        }
    }
    return true;
}

export function applyOptimizerFlags(win = typeof window !== 'undefined' ? window : null) {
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
            Object.assign(flags, YT_OPT_FLAGS);
            updated = true;
        } catch {}
    }
    return updated;
}

export function injectOptimizerStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || doc.getElementById?.(YT_OPT_CSS_ID)) return false;
    const target = doc.head || doc.documentElement;
    if (!target || typeof doc.createElement !== 'function') return false;
    const style = doc.createElement('style');
    style.id = YT_OPT_CSS_ID;
    style.textContent = YT_OPT_CSS;
    target.appendChild?.(style);
    return true;
}

function bindOptFlag(win, isEnabled) {
    if (typeof isEnabled === 'function') {
        win.__supratubeYtOptEnabled = isEnabled;
    } else if (typeof win.__supratubeYtOptEnabled !== 'function') {
        win.__supratubeYtOptEnabled = () => false;
    }
    return () => {
        try { return Boolean(win.__supratubeYtOptEnabled?.()); } catch { return false; }
    };
}

export function installFastCodecGuard({
    win = typeof window !== 'undefined' ? window : null,
    isEnabled
} = {}) {
    if (!win) return false;
    const isOn = bindOptFlag(win, isEnabled);
    detectAv1HardwareSupport(win);
    if (win.__supratubeFastCodecGuard) return false;

    const shouldDropAv1 = type => isOn() && win.__supratubeAv1Hw === false && AV1_CODEC_RE.test(String(type || ''));
    let patched = false;

    for (const msName of ['MediaSource', 'ManagedMediaSource']) {
        try {
            const ms = win[msName];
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
    }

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

    if (patched) win.__supratubeFastCodecGuard = true;
    return patched;
}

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
    const isOn = bindOptFlag(win, isEnabled);
    if (win.__supratubeTelemetrySilencer) return false;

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

// Solo frena temporizadores <16ms en pestañas ocultas; en primer plano no interfiere con el reproductor.
export function installHiddenTabTimerThrottle({
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    isEnabled
} = {}) {
    if (!win || typeof win.setTimeout !== 'function' || typeof win.setInterval !== 'function') {
        return false;
    }
    const isOn = bindOptFlag(win, isEnabled);
    if (win.__supratubeHiddenTimerThrottle) return false;

    const wrapTimer = origFn => {
        const wrapped = function (fn, delay) {
            const ms = Number(delay) || 0;
            if (doc?.hidden && typeof fn === 'function' && ms > 0 && ms < 16 && ms !== 17000 && isOn()) {
                const nextArgs = Array.prototype.slice.call(arguments);
                nextArgs[1] = 100;
                return origFn.apply(this, nextArgs);
            }
            return origFn.apply(this, arguments);
        };
        try { wrapped.toString = origFn.toString.bind(origFn); } catch {}
        return wrapped;
    };

    win.setTimeout = wrapTimer(win.setTimeout);
    win.setInterval = wrapTimer(win.setInterval);
    win.__supratubeHiddenTimerThrottle = true;
    return true;
}

// Elimina iframes dummy sandbox="allow-same-origin" con about:blank que deja YouTube tras cargar.
export function installBlankIframeCleaner({
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    isEnabled
} = {}) {
    if (!win || !doc || typeof doc.addEventListener !== 'function') return false;
    const isOn = bindOptFlag(win, isEnabled);
    if (win.__supratubeBlankIframeCleaner) return false;

    const onIframeEvent = ev => {
        if (!isOn()) return;
        const target = ev?.target;
        if (!target || target.nodeName !== 'IFRAME') return;
        if (target.getAttribute?.('sandbox') !== 'allow-same-origin') return;
        const src = String(target.getAttribute?.('src') || '');
        if (src.includes('about:blank') && !src.includes('://')) {
            try { target.remove?.(); } catch {}
        }
    };
    doc.addEventListener('load', onIframeEvent, { capture: true, passive: true });
    doc.addEventListener('error', onIframeEvent, { capture: true, passive: true });
    win.__supratubeBlankIframeCleaner = true;
    return true;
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

export function reclaimOffscreenShorts(doc = typeof document !== 'undefined' ? document : null, { maxDistance = 2 } = {}) {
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
                if (dist > maxDistance + 2) {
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

export function warmAdjacentShorts(doc = typeof document !== 'undefined' ? document : null, { lookahead = 2 } = {}) {
    if (!doc?.querySelectorAll) return { warmedReels: 0, warmedImages: 0, warmedVideos: 0 };
    const reels = doc.querySelectorAll('ytd-reel-video-renderer, ytd-reel-video-renderer-cow');
    const total = reels?.length || 0;
    if (!total) return { warmedReels: 0, warmedImages: 0, warmedVideos: 0 };

    let activeIdx = -1;
    for (let i = 0; i < total; i++) {
        if (reels[i]?.hasAttribute?.('is-active')) {
            activeIdx = i;
            break;
        }
    }
    if (activeIdx < 0) return { warmedReels: 0, warmedImages: 0, warmedVideos: 0 };

    let warmedReels = 0;
    let warmedImages = 0;
    let warmedVideos = 0;
    const endIdx = Math.min(total - 1, activeIdx + Math.max(1, lookahead));
    for (let i = activeIdx + 1; i <= endIdx; i++) {
        const el = reels[i];
        if (!el) continue;
        warmedReels++;
        if (el.dataset?.stReclaimed === '1') {
            if (el.style) el.style.visibility = '';
            delete el.dataset.stReclaimed;
        } else if (el.style?.visibility === 'hidden') {
            el.style.visibility = '';
        }
        if (i === activeIdx + 1 && typeof el.querySelectorAll === 'function') {
            const imgs = el.querySelectorAll('img') || [];
            for (let k = 0; k < imgs.length; k++) {
                const img = imgs[k];
                if (!img) continue;
                try {
                    img.decoding = 'async';
                    img.loading = 'eager';
                    img.setAttribute?.('fetchpriority', 'high');
                    warmedImages++;
                } catch {}
            }
            const videos = el.querySelectorAll('video') || [];
            for (let j = 0; j < videos.length; j++) {
                const v = videos[j];
                if (!v) continue;
                const src = v.getAttribute?.('src') || v.currentSrc || v.src || '';
                if (!src) continue;
                try {
                    if (v.preload !== 'auto') {
                        v.preload = 'auto';
                        warmedVideos++;
                    }
                } catch {}
            }
        }
    }
    return { warmedReels, warmedImages, warmedVideos };
}

export function ensureShortsVideoPlaying({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    videoId = ''
} = {}) {
    const vid = String(videoId || '').trim();
    if (!doc || !win || !vid) return () => {};

    const guard = win.__supratubeShortsPlayGuard || (win.__supratubeShortsPlayGuard = {
        timers: [],
        activeVid: '',
        cancelAll: () => {}
    });
    if (guard.activeVid === vid && guard.timers.length > 0) {
        return guard.cancelAll;
    }
    const clearT = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;
    const setT = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
    for (let i = 0; i < guard.timers.length; i++) {
        try { clearT(guard.timers[i]); } catch {}
    }
    guard.timers.length = 0;
    guard.activeVid = vid;

    let canceled = false;
    const cancelAll = () => {
        canceled = true;
        for (let i = 0; i < guard.timers.length; i++) {
            try { clearT(guard.timers[i]); } catch {}
        }
        guard.timers.length = 0;
        if (guard.activeVid === vid) guard.activeVid = '';
    };
    guard.cancelAll = cancelAll;

    const findShortsPlayer = () => {
        const p1 = doc.querySelector?.('ytd-reel-video-renderer[is-active] #shorts-player');
        if (p1 && p1.isConnected !== false) return p1;
        const p2 = doc.getElementById?.('shorts-player');
        if (p2 && p2.isConnected !== false && !p2.hidden && !p2.closest?.('[hidden]')) return p2;
        return null;
    };

    const runCheck = () => {
        if (canceled || doc.hidden) return;
        const path = String(win.location?.pathname || '');
        if (!path.startsWith('/shorts/')) {
            cancelAll();
            return;
        }
        const player = findShortsPlayer();
        const video = player?.querySelector?.('video') || null;
        if (!player || !video) return;

        const playerVid = player.getVideoData?.()?.video_id || '';
        if (playerVid && playerVid !== vid) return;

        const curTime = Number(video.currentTime) || 0;
        const readyState = Number(video.readyState) || 0;
        const playerState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
        const userPaused = video.dataset?.stUserPaused === '1' || (playerState === 2 && curTime > 0.25);
        if (userPaused) {
            cancelAll();
            return;
        }
        if (!video.paused && (readyState >= 2 || curTime > 0)) {
            cancelAll();
            return;
        }
        if (curTime === 0 && (readyState < 2 || video.paused)) {
            try { player.playVideo?.(); } catch {}
            try {
                const p = video.play?.();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch {}
        }
    };

    for (const ms of [450, 1150]) {
        const tid = setT(runCheck, ms);
        if (typeof tid?.unref === 'function') tid.unref();
        guard.timers.push(tid);
    }

    return cancelAll;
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

export function reclaimYouTubeMedia(doc = typeof document !== 'undefined' ? document : null, { isShorts = false } = {}) {
    if (!doc) return { shorts: null, warmed: null, paused: 0, lcpTagged: false, imgsTagged: 0 };
    if (isShorts) {
        const shorts = reclaimOffscreenShorts(doc);
        const warmed = warmAdjacentShorts(doc);
        return { shorts, warmed, paused: shorts.paused, lcpTagged: false, imgsTagged: warmed.warmedImages };
    }
    let paused = 0;
    let lcpTagged = false;
    let imgsTagged = 0;
    try {
        const thumb = doc.querySelector?.('.ytp-cued-thumbnail-overlay-image');
        if (thumb && typeof thumb.setAttribute === 'function' && thumb.getAttribute?.('fetchpriority') !== 'high') {
            thumb.setAttribute('fetchpriority', 'high');
            thumb.setAttribute('loading', 'eager');
            lcpTagged = true;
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
    try {
        const imgs = doc.querySelectorAll?.('ytd-browse img, ytd-search img, ytd-watch-next-secondary-results-renderer img, ytd-comments img') || [];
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
            if (changed) imgsTagged++;
        }
    } catch {}
    return { shorts: null, paused, lcpTagged, imgsTagged };
}

const YOU_THERE_RE = /sigues\s+ah[ií]|seguir\s+viendo|continue\s+watching|video\s+paused|v[ií]deo\s+en\s+pausa|still\s+watching|are\s+you\s+still\s+there|вы\s+ещ[её]\s+здесь|还在观看|視聴を続けますか/i;

function isDialogVisible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    const hiddenAttr = el.getAttribute?.('hidden');
    if (hiddenAttr !== null && hiddenAttr !== undefined) return false;
    if (String(el.getAttribute?.('aria-hidden') || '').toLowerCase() === 'true') return false;
    const styleDisplay = String(el.style?.display || '').toLowerCase();
    if (styleDisplay === 'none') return false;
    if (el.closest?.('[hidden]')) return false;
    if (typeof el.tagName === 'string' && el.tagName.toUpperCase() === 'TP-YT-PAPER-DIALOG') {
        const hasOpened = typeof el.hasAttribute === 'function' ? el.hasAttribute('opened') : Boolean(el.opened);
        const ariaModal = String(el.getAttribute?.('aria-modal') || '').toLowerCase() === 'true';
        if (!hasOpened && !ariaModal && styleDisplay === '') {
            if (!el.querySelector?.('yt-confirm-dialog-renderer')) return false;
        }
    }
    return true;
}

function isYouThereDialog(el) {
    if (!isDialogVisible(el)) return false;
    const dialogStyle = String(el.getAttribute?.('dialog-style') || '');
    const cls = String(el.className || '');
    if (/YOU_THERE/i.test(dialogStyle) || /you-there/i.test(cls)) return true;
    const txt = String(el.textContent || '');
    return YOU_THERE_RE.test(txt);
}

function hasVisibleConfirmOrYouThereDialog(doc) {
    if (!doc?.querySelectorAll) return false;
    const nodes = doc.querySelectorAll('yt-confirm-dialog-renderer, tp-yt-paper-dialog:not([hidden]), yt-dialog-view-model') || [];
    for (let i = 0; i < nodes.length; i++) {
        if (isDialogVisible(nodes[i])) return true;
    }
    return false;
}

export function dismissYouTherePrompt(
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    { player = null, video = null } = {}
) {
    if (!doc || !win) return false;
    try { win._lact = Date.now(); } catch {}

    const nodes = doc.querySelectorAll?.('yt-confirm-dialog-renderer, tp-yt-paper-dialog:not([hidden]), yt-dialog-view-model') || [];
    let target = null;
    for (let i = 0; i < nodes.length; i++) {
        if (isYouThereDialog(nodes[i])) {
            target = nodes[i];
            break;
        }
    }
    if (!target) return false;

    const now = Date.now();
    const lastAt = Number(win.__supratubeLastYouThereAt || 0);
    if (lastAt && now - lastAt < 1500) {
        return false;
    }

    const confirmBtn =
        target.querySelector?.('#confirm-button button, #confirm-button yt-button-shape button, #confirm-button, button[aria-label="Sí"], button[aria-label="Yes"]') ||
        null;
    if (!confirmBtn) return false;

    try { win.__supratubeLastYouThereAt = now; } catch {}
    try { confirmBtn.click?.(); } catch {}

    const activePlayer = player || doc.querySelector?.('ytd-watch-flexy:not([hidden]) #movie_player') || doc.getElementById?.('movie_player');
    const activeVideo = video || activePlayer?.querySelector?.('video') || doc.querySelector?.('video.html5-main-video, video');
    const setT = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : (typeof setTimeout === 'function' ? setTimeout : null);
    if (setT) {
        setT(() => {
            try {
                const openDialogs = doc.querySelectorAll?.('tp-yt-paper-dialog[opened]:not([hidden])') || [];
                let anyOpen = false;
                for (let i = 0; i < openDialogs.length; i++) {
                    if (isDialogVisible(openDialogs[i])) {
                        anyOpen = true;
                        break;
                    }
                }
                if (!anyOpen) {
                    const backdrops = doc.querySelectorAll?.('tp-yt-iron-overlay-backdrop[opened]') || [];
                    for (let i = 0; i < backdrops.length; i++) {
                        try { backdrops[i].removeAttribute?.('opened'); } catch {}
                        try { backdrops[i].remove?.(); } catch {}
                    }
                }
                if (activeVideo && activeVideo.paused && !activeVideo.ended && activeVideo.dataset?.stUserPaused !== '1') {
                    try { activePlayer?.playVideo?.(); } catch {}
                    try {
                        const p = activeVideo.play?.();
                        if (p && typeof p.catch === 'function') p.catch(() => {});
                    } catch {}
                }
            } catch {}
        }, 180);
    }
    return true;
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
        if (hasVisibleConfirmOrYouThereDialog(doc)) {
            dismissYouTherePrompt(doc, win, { player, video });
            return;
        }
        if ((player?.classList?.contains?.('paused-mode') || video?.dataset?.stUserPaused === '1') && video?.currentSrc) {
            cancelAll();
            return;
        }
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

        const getListId = () => {
            try {
                const href = String(win.location?.href || '');
                const m = href.match(/[?&]list=([^&#]+)/);
                return m ? decodeURIComponent(m[1]) : '';
            } catch {
                return '';
            }
        };

        const kickPlayer = () => {
            let kicked = false;
            const listId = getListId();
            const callLoad = target => {
                if (typeof target?.loadVideoById !== 'function') return false;
                try {
                    if (listId) target.loadVideoById({ videoId: vid, list: listId, listType: 'playlist' });
                    else target.loadVideoById(vid);
                    return true;
                } catch {
                    try {
                        target.loadVideoById(vid);
                        return true;
                    } catch {
                        return false;
                    }
                }
            };
            if (player && callLoad(player)) {
                kicked = true;
                try { player.playVideo?.(); } catch {}
            }
            if (!kicked) {
                try {
                    const ytdPlayer = doc.querySelector?.('ytd-watch-flexy:not([hidden]) ytd-player, ytd-player');
                    const inner = ytdPlayer?.getPlayer?.() || ytdPlayer?.player_ || null;
                    if (callLoad(inner)) {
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
            if (hasVisibleConfirmOrYouThereDialog(doc)) return;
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

export function createFramePressureMonitor({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    lateMs = 20,
    windowSize = 60,
    strainedAt = 12,
    easedAt = 3,
    holdMs = 20000,
    nowFn = Date.now
} = {}) {
    const recent = [];
    let lateCount = 0;
    let strained = false;
    let strainedSince = 0;
    let rafId = null;
    let lastTs = 0;
    let running = false;

    const syncDataset = () => {
        try {
            const ds = doc?.documentElement?.dataset;
            if (!ds) return;
            if (strained) ds.supratubeFramePressure = '1';
            else delete ds.supratubeFramePressure;
        } catch {}
    };

    const recordFrame = (isLate, now = nowFn()) => {
        const flag = Boolean(isLate);
        recent.push(flag);
        if (flag) lateCount++;
        if (recent.length > windowSize && recent.shift()) lateCount--;
        if (!strained && recent.length === windowSize && lateCount >= strainedAt) {
            strained = true;
            strainedSince = now;
            syncDataset();
        } else if (strained && lateCount <= easedAt && now - strainedSince >= holdMs) {
            strained = false;
            strainedSince = 0;
            syncDataset();
        }
        return strained;
    };

    const onFrame = ts => {
        if (!running) return;
        if (lastTs > 0) {
            const delta = ts - lastTs;
            if (delta > 0 && delta <= 250) {
                recordFrame(delta > lateMs, nowFn());
            }
        }
        lastTs = ts;
        if (typeof win?.requestAnimationFrame === 'function') {
            rafId = win.requestAnimationFrame(onFrame);
        } else {
            running = false;
            rafId = null;
        }
    };

    const start = () => {
        if (running || typeof win?.requestAnimationFrame !== 'function') return false;
        running = true;
        lastTs = 0;
        rafId = win.requestAnimationFrame(onFrame);
        return true;
    };

    const stop = () => {
        running = false;
        lastTs = 0;
        if (rafId !== null && typeof win?.cancelAnimationFrame === 'function') {
            try { win.cancelAnimationFrame(rafId); } catch {}
        }
        rafId = null;
        strained = false;
        strainedSince = 0;
        syncDataset();
    };

    const reset = () => {
        recent.length = 0;
        lateCount = 0;
        strained = false;
        strainedSince = 0;
        lastTs = 0;
        syncDataset();
    };

    return {
        recordFrame,
        start,
        stop,
        reset,
        isStrained: () => strained
    };
}

export function createSettledPlayback({ neededSec = 5, aheadSec = 10 } = {}) {
    let waiting = false;
    let settled = false;
    let prevPos = null;
    let progressSec = 0;

    return {
        start() {
            waiting = true;
            settled = false;
            prevPos = null;
            progressSec = 0;
        },
        stop() {
            waiting = false;
            prevPos = null;
            progressSec = 0;
        },
        isSettled: () => settled,
        observe({ position = 0, playing = false, buffering = false, decoded = false, bufferedEnd = 0, duration = 0 } = {}) {
            if (!waiting) return false;
            const pos = Number(position) || 0;
            const prev = prevPos;
            prevPos = pos;
            if (prev === null) return false;
            const advance = pos - prev;
            if (!playing || buffering || !decoded || advance < 0 || advance > 2) {
                progressSec = 0;
                return false;
            }
            progressSec += advance;
            if (progressSec < neededSec) return false;
            const dur = Number(duration) || 0;
            const bufEnd = Number(bufferedEnd) || 0;
            const toEnd = dur > 0 && bufEnd >= dur - 1;
            if (bufEnd - pos < aheadSec && !toEnd) return false;
            waiting = false;
            settled = true;
            return true;
        }
    };
}

export function createLongPauseDetector({ afterMs = 30 * 60 * 1000, nowFn = Date.now } = {}) {
    let pausedAt = null;
    let pausedVid = '';

    return {
        observe({ playing = false, videoId = '' } = {}) {
            const vid = String(videoId || '');
            if (!vid) return false;
            if (!playing) {
                if (pausedVid !== vid) {
                    pausedVid = vid;
                    pausedAt = nowFn();
                }
                return false;
            }
            if (pausedVid === vid && pausedAt !== null) {
                const elapsed = nowFn() - pausedAt;
                pausedAt = null;
                pausedVid = '';
                return elapsed >= afterMs;
            }
            pausedAt = null;
            pausedVid = '';
            return false;
        },
        reset() {
            pausedAt = null;
            pausedVid = '';
        }
    };
}

export function createResumePoint({ windowMs = 15000, nowFn = Date.now } = {}) {
    let position = 0;
    let observedAt = null;
    let beforeJump = null;
    let jumpedAt = null;

    return {
        start(initialPos = 0) {
            position = Math.max(0, Number(initialPos) || 0);
            observedAt = null;
            beforeJump = null;
            jumpedAt = null;
        },
        observe(nextPos = 0, rate = 1) {
            const now = nowFn();
            const pos = Math.max(0, Number(nextPos) || 0);
            if (observedAt !== null) {
                const elapsedSec = Math.max(0, (now - observedAt) / 1000);
                const allowed = elapsedSec * (Number(rate) || 1) + 2;
                const recentJump = jumpedAt !== null && now - jumpedAt <= windowMs;
                if (pos - position > allowed && !recentJump) {
                    beforeJump = position;
                    jumpedAt = now;
                }
            }
            position = pos;
            observedAt = now;
        },
        current: () => position,
        beforeFailure() {
            if (jumpedAt === null || nowFn() - jumpedAt > windowMs || beforeJump === null) {
                return position;
            }
            return beforeJump;
        }
    };
}

export function endedEarly(position, duration) {
    const pos = Number(position) || 0;
    const dur = Number(duration) || 0;
    return dur > 30 && pos > 0 && pos < dur - 5;
}

export function createPlaybackRecovery({
    maxAttempts = 3,
    windowMs = 120000,
    stallTimeoutMs = 20000,
    nowFn = Date.now
} = {}) {
    const attempts = [];
    let pendingPos = null;
    let observedAt = null;
    let advancedAt = null;
    let progressSec = 0;

    const cancelPending = () => {
        pendingPos = null;
        observedAt = null;
        advancedAt = null;
        progressSec = 0;
    };

    const reset = () => {
        attempts.length = 0;
        cancelPending();
    };

    return {
        tryAttempt(position = 0) {
            const now = nowFn();
            while (attempts.length && now - attempts[0] > windowMs) {
                attempts.shift();
            }
            if (attempts.length >= maxAttempts) return false;
            attempts.push(now);
            pendingPos = Math.max(0, Number(position) || 0);
            observedAt = now;
            advancedAt = now;
            progressSec = 0;
            return true;
        },
        observeProgress({ position = 0, playing = false, buffering = false, decoded = false, rate = 1 } = {}) {
            if (pendingPos === null) return false;
            const now = nowFn();
            const pos = Math.max(0, Number(position) || 0);
            const elapsedSec = observedAt !== null ? Math.max(0, (now - observedAt) / 1000) : 0;
            const advance = pos - pendingPos;
            pendingPos = pos;
            observedAt = now;
            const maxAdvance = elapsedSec * (Number(rate) || 1) + 0.5;
            if (!playing || buffering || !decoded || advance < 0 || advance > maxAdvance) {
                progressSec = 0;
                return false;
            }
            if (advance === 0) return false;
            advancedAt = now;
            progressSec += advance;
            if (progressSec < 10) return false;
            reset();
            return true;
        },
        isStalled: () => pendingPos !== null && advancedAt !== null && nowFn() - advancedAt >= stallTimeoutMs,
        awaitingProgress: () => pendingPos !== null,
        cancelPending,
        reset
    };
}

export function createYouTubeOptimizerController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null
} = {}) {
    let enabledFlag = true;
    let lastReclaimAt = 0;
    const isEnabled = () => enabledFlag;
    const framePressure = createFramePressureMonitor({ doc, win });

    const disableUi = () => {
        framePressure.stop();
        try {
            if (doc?.documentElement?.dataset) {
                delete doc.documentElement.dataset.supratubeYtOpt;
            }
        } catch {}
        restoreReclaimedShorts(doc);
    };

    return {
        framePressure,
        tick({ enabled = true, pathname = '', force = false } = {}) {
            enabledFlag = enabled !== false;
            if (!enabledFlag) {
                disableUi();
                return false;
            }
            const curPath = String(pathname || win?.location?.pathname || '');
            const isShorts = curPath.startsWith('/shorts/');
            try {
                if (doc?.documentElement?.dataset) {
                    doc.documentElement.dataset.supratubeYtOpt = '1';
                }
            } catch {}
            injectOptimizerStyles(doc);
            injectFastPreconnect(doc);
            applyOptimizerFlags(win);
            installFastCodecGuard({ win, isEnabled });
            installTelemetrySilencer({ win, isEnabled });
            installHiddenTabTimerThrottle({ win, doc, isEnabled });
            installBlankIframeCleaner({ win, doc, isEnabled });
            framePressure.start();
            if (!isShorts) restoreReclaimedShorts(doc);
            const now = Date.now();
            const intervalMs = isShorts ? 2000 : 3500;
            if (force || now - lastReclaimAt >= intervalMs) {
                lastReclaimAt = now;
                reclaimYouTubeMedia(doc, { isShorts });
            }
            return true;
        },
        destroy() {
            enabledFlag = false;
            disableUi();
        }
    };
}
