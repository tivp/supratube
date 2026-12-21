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
    html[data-supratube-yt-opt="1"] #shorts-container,
    html[data-supratube-yt-opt="1"] #shorts-inner-container {
        scroll-behavior: auto !important;
    }
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer[is-active] #player-container {
        backface-visibility: hidden;
    }
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer:not([is-active]) {
        content-visibility: auto !important;
        contain: layout style paint !important;
        contain-intrinsic-size: 1px 100vh !important;
    }
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer:not([is-active]) * {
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
    html[data-supratube-yt-opt="1"] yt-animated-rolling-number *,
    html[data-supratube-yt-opt="1"] ytd-browse *,
    html[data-supratube-yt-opt="1"] ytd-search *,
    html[data-supratube-yt-opt="1"] ytd-watch-flexy #below *,
    html[data-supratube-yt-opt="1"] ytd-watch-flexy #secondary * {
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

export function resolveYtOptimizerEnabled(settings) {
    if (settings && typeof settings === 'object') {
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
    if (win.__supratubeFastCodecGuard) return false;

    const shouldDropAv1 = type => isOn() && AV1_CODEC_RE.test(String(type || ''));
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

export function reclaimYouTubeMedia(doc = typeof document !== 'undefined' ? document : null, { isShorts = false } = {}) {
    if (!doc) return { shorts: null, paused: 0, lcpTagged: false, imgsTagged: 0 };
    if (isShorts) {
        const shorts = reclaimOffscreenShorts(doc);
        return { shorts, paused: shorts.paused, lcpTagged: false, imgsTagged: 0 };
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

export function createYouTubeOptimizerController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null
} = {}) {
    let enabledFlag = true;
    let lastReclaimAt = 0;
    const isEnabled = () => enabledFlag;

    const disableUi = () => {
        try {
            if (doc?.documentElement?.dataset) {
                delete doc.documentElement.dataset.supratubeYtOpt;
            }
        } catch {}
        restoreReclaimedShorts(doc);
    };

    return {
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
            if (!isShorts) restoreReclaimedShorts(doc);
            const now = Date.now();
            const intervalMs = isShorts ? 1500 : 3500;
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
