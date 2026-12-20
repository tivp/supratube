// Provee GM_xmlhttpRequest, GM_addStyle, GM_getValue y GM_setValue en el mundo MAIN.

(() => {
    'use strict';

    if (typeof window !== 'undefined' && window.top !== window.self) {
        return;
    }

    if (!window.__supratubeAntiAdblockCore) {
        window.__supratubeAntiAdblockCore = true;

        const ROT_STATES = ['param_first', 'oaeb', 'param_second', 'pyv', 'client_screen', 'ad_type', 'none'];
        const ROT_PARAMS = new Set(['eAFgAQ', 'oAEBogYBLg', '8AUB']);
        const EXCLUDED_PLAYABILITY = new Set([
            'LOGIN_REQUIRED',
            'CONTENT_CHECK_REQUIRED',
            'AGE_CHECK_REQUIRED',
            'AGE_VERIFICATION_REQUIRED'
        ]);
        const origJsonParse = typeof JSON?.parse === 'function' ? JSON.parse.bind(JSON) : null;
        const origJsonStringify = typeof JSON?.stringify === 'function' ? JSON.stringify.bind(JSON) : null;
        const origVisibilityDesc = (() => {
            try { return Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState') || null; }
            catch { return null; }
        })();

        const isAntiAdblockEnabled = () => {
            try {
                const raw = document?.documentElement?.dataset?.supratubeSettings;
                if (raw && origJsonParse) {
                    const parsed = origJsonParse(raw);
                    if (parsed && typeof parsed === 'object' && 'antiAdblock' in parsed) {
                        return parsed.antiAdblock !== false;
                    }
                }
            } catch {}
            try {
                return localStorage.getItem('supratube_anti_adblock_enabled') !== '0';
            } catch {
                return true;
            }
        };

        const isExcludedPath = () => {
            try {
                const path = String(window.location?.pathname || '');
                const href = String(window.location?.href || '');
                return path.startsWith('/shorts/') || path.startsWith('/tv') || href.includes('youtube.com/tv');
            } catch {
                return false;
            }
        };

        const inPlaylist = msg => {
            try {
                if (msg && (msg.playlistId || msg.playerRequest?.playlistId)) return true;
                return String(window.location?.search || '').includes('list=');
            } catch {
                return false;
            }
        };

        const patchVisibilityVisible = () => {
            try {
                Object.defineProperty(document, 'visibilityState', {
                    get: () => 'visible',
                    configurable: true
                });
            } catch {}
        };

        const restoreVisibility = () => {
            try {
                if (origVisibilityDesc) {
                    Object.defineProperty(document, 'visibilityState', origVisibilityDesc);
                }
            } catch {}
        };

        const rot = window.__supratubeAntiAdblockRot || (() => {
            const r = {
                state: 'param_first',
                stickyState: '',
                lastVideoId: '',
                lastAdvanceAt: 0,
                lastReloadAt: 0,
                reloadCountForVid: 0,
                stallDetected: false,
                finalReloadedVids: new Set(),
                confirmKey: '',
                confirmCount: 0,
                trackVideo(vid) {
                    const clean = String(vid || '').trim();
                    if (!clean || clean === r.lastVideoId) return;
                    r.lastVideoId = clean;
                    r.reloadCountForVid = 0;
                    r.lastAdvanceAt = 0;
                    r.lastReloadAt = 0;
                    r.stallDetected = false;
                    r.confirmKey = '';
                    r.confirmCount = 0;
                    r.state = r.stickyState || 'param_first';
                },
                advanceState(now = Date.now()) {
                    if (r.state === 'none') return r.state;
                    if (now - r.lastAdvanceAt < 1400) return r.state;
                    r.lastAdvanceAt = now;
                    const idx = ROT_STATES.indexOf(r.state);
                    const nextIdx = idx < 0 ? 0 : Math.min(ROT_STATES.length - 1, idx + 1);
                    r.state = ROT_STATES[nextIdx];
                    if (r.state === 'none') restoreVisibility();
                    return r.state;
                },
                markPlayable(vid = '') {
                    if (vid && r.lastVideoId && vid !== r.lastVideoId) return;
                    r.stallDetected = false;
                    if (r.state && r.state !== 'none' && r.state !== 'idle') {
                        r.stickyState = r.state;
                    }
                },
                restoreVisibility,
                disable() {
                    r.state = 'none';
                    r.stallDetected = false;
                    restoreVisibility();
                }
            };
            window.__supratubeAntiAdblockRot = r;
            return r;
        })();

        const appendReloadXhr = cpc => {
            if (!cpc || typeof cpc !== 'object') return;
            if (typeof cpc.referer === 'string' && !cpc.referer.endsWith('#reloadxhr')) {
                cpc.referer += '#reloadxhr';
            }
            cpc.lactMilliseconds = String(Date.now());
        };

        const transformPlaybackContext = (msg, pc, state) => {
            try {
                if (!msg?.context?.client || !pc || typeof pc !== 'object') return false;
                if (msg.createCommentParams) return false;
                if (!state || state === 'idle' || state === 'none') {
                    if (state === 'none') restoreVisibility();
                    return false;
                }
                if ('vis' in pc || 'lactMilliseconds' in pc) return false;

                const nested = Boolean(msg.playerRequest && typeof msg.playerRequest === 'object');
                const playlist = inPlaylist(msg);
                const targets = [msg, msg.playerRequest, pc];
                for (let i = 0; i < targets.length; i++) {
                    const t = targets[i];
                    if (t && ROT_PARAMS.has(t.params)) {
                        try { delete t.params; } catch {}
                    }
                }
                if (pc.adPlaybackContext && typeof pc.adPlaybackContext === 'object') {
                    try {
                        delete pc.adPlaybackContext.pyv;
                        if (pc.adPlaybackContext.adType === 'AD_TYPE_INSTREAM') {
                            delete pc.adPlaybackContext.adType;
                        }
                        if (Object.keys(pc.adPlaybackContext).length === 0) {
                            delete pc.adPlaybackContext;
                        }
                    } catch {}
                }

                try {
                    if (msg.context.client.configInfo && 'appInstallData' in msg.context.client.configInfo) {
                        delete msg.context.client.configInfo.appInstallData;
                    }
                } catch {}

                const putParams = val => {
                    if (nested) msg.playerRequest.params = val;
                    else msg.params = val;
                    pc.params = val;
                };
                const isYahi = typeof msg.params === 'string' && msg.params.startsWith('YAHI');
                const cpc = pc.contentPlaybackContext;

                if (state === 'param_first') {
                    if (isYahi) return false;
                    putParams('eAFgAQ');
                    appendReloadXhr(cpc);
                    patchVisibilityVisible();
                    return true;
                }
                if (state === 'oaeb') {
                    if (isYahi) return false;
                    putParams('oAEBogYBLg');
                    appendReloadXhr(cpc);
                    patchVisibilityVisible();
                    return true;
                }
                if (state === 'param_second') {
                    if (isYahi) return false;
                    putParams('8AUB');
                    if (!playlist && msg.context.client.clientName === 'WEB') {
                        msg.context.client.clientScreen = 'CHANNEL';
                    }
                    appendReloadXhr(cpc);
                    patchVisibilityVisible();
                    return true;
                }
                if (state === 'pyv') {
                    pc.adPlaybackContext = Object.assign({}, pc.adPlaybackContext, { pyv: true });
                    appendReloadXhr(cpc);
                    patchVisibilityVisible();
                    return true;
                }
                if (state === 'client_screen') {
                    if (!playlist && msg.context.client.clientName === 'WEB') {
                        msg.context.client.clientScreen = 'CHANNEL';
                    }
                    appendReloadXhr(cpc);
                    patchVisibilityVisible();
                    return true;
                }
                if (state === 'ad_type') {
                    pc.adPlaybackContext = Object.assign({}, pc.adPlaybackContext, { adType: 'AD_TYPE_INSTREAM' });
                    appendReloadXhr(cpc);
                    patchVisibilityVisible();
                    return true;
                }
                return false;
            } catch {
                return false;
            }
        };

        const transformPayloadString = str => {
            try {
                if (!origJsonParse || !origJsonStringify || typeof str !== 'string') return str;
                if (!str.includes('"contentPlaybackContext"') && !str.includes('"adSignalsInfo"')) return str;
                if (!isAntiAdblockEnabled() || isExcludedPath() || rot.state === 'none' || rot.state === 'idle') return str;
                const parsed = origJsonParse(str);
                if (!parsed?.context?.client) return str;
                let changed = false;
                if (parsed.playbackContext && transformPlaybackContext(parsed, parsed.playbackContext, rot.state)) {
                    changed = true;
                }
                if (parsed.playerRequest?.playbackContext && transformPlaybackContext(parsed, parsed.playerRequest.playbackContext, rot.state)) {
                    changed = true;
                }
                return changed ? origJsonStringify(parsed) : str;
            } catch {
                return str;
            }
        };

        const isRecoverableJsonBlock = (ps, rawStr) => {
            const status = String(ps?.status || '');
            if (EXCLUDED_PLAYABILITY.has(status)) return false;
            if (ps?.errorScreen?.playerCaptchaViewModel) return false;
            if (rawStr && (rawStr.includes('answer/2802245') || rawStr.includes('playerCaptchaViewModel') || rawStr.includes('CONTENT_CHECK_REQUIRED'))) {
                return false;
            }
            if (status === 'UNPLAYABLE') return true;
            return Boolean(rawStr && rawStr.includes('playerErrorMessageRenderer'));
        };

        // 1. google_ad_status = 1
        try {
            const desc = Object.getOwnPropertyDescriptor(window, 'google_ad_status');
            if (!desc || desc.configurable !== false) {
                Object.defineProperty(window, 'google_ad_status', {
                    configurable: true,
                    enumerable: true,
                    get() { return 1; },
                    set() {}
                });
            }
        } catch {
            try { window.google_ad_status = 1; } catch {}
        }

        // 2. TextEncoder.prototype.encode (direct fast wrapper, no Proxy overhead)
        try {
            const teProto = window.TextEncoder?.prototype;
            if (teProto && typeof teProto.encode === 'function' && !teProto.encode.__supratubeTextEncoderTrapped) {
                const origEncode = teProto.encode;
                const wrappedEncode = function (input) {
                    if (typeof input === 'string' && input.length >= 40 && isAntiAdblockEnabled() && !isExcludedPath()) {
                        try {
                            const out = transformPayloadString(input);
                            if (out !== input) return origEncode.call(this, out);
                        } catch {}
                    }
                    return origEncode.apply(this, arguments);
                };
                wrappedEncode.__supratubeTextEncoderTrapped = true;
                teProto.encode = wrappedEncode;
            }
        } catch {}

        // 3. Request constructor
        try {
            const NativeRequest = window.Request;
            if (NativeRequest && !NativeRequest.__supratubeRequestTrapped && typeof Proxy === 'function') {
                const wrappedRequest = new Proxy(NativeRequest, {
                    construct(Target, args, newTarget) {
                        try {
                            const url = args[0];
                            const init = args[1];
                            if (
                                typeof url === 'string' &&
                                url.includes('youtubei') &&
                                init &&
                                typeof init.body === 'string' &&
                                isAntiAdblockEnabled() &&
                                !isExcludedPath()
                            ) {
                                const out = transformPayloadString(init.body);
                                if (out !== init.body) {
                                    args[1] = { ...init, body: out };
                                }
                            }
                        } catch {}
                        return Reflect.construct(Target, args, newTarget);
                    }
                });
                wrappedRequest.__supratubeRequestTrapped = true;
                window.Request = wrappedRequest;
            }
        } catch {}

        // 4. JSON.stringify (direct fast wrapper, no Proxy overhead)
        try {
            if (window.JSON && typeof window.JSON.stringify === 'function' && !window.JSON.stringify.__supratubeJsonStringifyTrapped) {
                const origStringifyFn = window.JSON.stringify;
                const wrappedStringify = function (value) {
                    if (
                        value &&
                        typeof value === 'object' &&
                        value.context &&
                        value.context.client &&
                        isAntiAdblockEnabled() &&
                        !isExcludedPath() &&
                        rot.state !== 'none' &&
                        rot.state !== 'idle'
                    ) {
                        try {
                            const pcs = [value.playbackContext, value.playerRequest?.playbackContext];
                            for (let i = 0; i < pcs.length; i++) {
                                const pc = pcs[i];
                                if (!pc || typeof pc !== 'object') continue;
                                const apc = pc.adPlaybackContext;
                                if (!apc || apc.pyv === true || apc.adType === 'AD_TYPE_INSTREAM') {
                                    transformPlaybackContext(value, pc, rot.state);
                                }
                            }
                        } catch {}
                    }
                    return origStringifyFn.apply(this, arguments);
                };
                wrappedStringify.__supratubeJsonStringifyTrapped = true;
                try { Object.defineProperty(window.JSON, 'stringify', { value: wrappedStringify, configurable: true, writable: true }); }
                catch { window.JSON.stringify = wrappedStringify; }
            }
        } catch {}

        // 5. XMLHttpRequest.prototype.send (direct fast wrapper, string or [string])
        try {
            const xhrProto = window.XMLHttpRequest?.prototype;
            if (xhrProto && typeof xhrProto.send === 'function' && !xhrProto.send.__supratubeXhrSendTrapped) {
                const origSend = xhrProto.send;
                const wrappedSend = function (body) {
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
                                    const ev = typeof window.Event === 'function' ? new window.Event(evType) : { type: evType };
                                    if (typeof self.dispatchEvent === 'function') self.dispatchEvent(ev);
                                    else if (typeof self[`on${evType}`] === 'function') self[`on${evType}`](ev);
                                } catch {}
                            }
                        });
                        return;
                    }
                    if (body && isAntiAdblockEnabled() && !isExcludedPath()) {
                        try {
                            const isArr = Array.isArray(body);
                            const raw = isArr ? body[0] : body;
                            if (typeof raw === 'string' && raw.length >= 40) {
                                const out = transformPayloadString(raw);
                                if (out !== raw) {
                                    if (isArr) {
                                        body[0] = out;
                                    } else {
                                        return origSend.call(this, out);
                                    }
                                }
                            }
                        } catch {}
                    }
                    return origSend.apply(this, arguments);
                };
                wrappedSend.__supratubeXhrSendTrapped = true;
                xhrProto.send = wrappedSend;
            }
        } catch {}

        // 6. JSON.parse (direct fast wrapper, no Proxy overhead)
        try {
            if (window.JSON && typeof window.JSON.parse === 'function' && !window.JSON.parse.__supratubeJsonParseTrapped) {
                const origParseFn = window.JSON.parse;
                const wrappedParse = function (text) {
                    const result = origParseFn.apply(this, arguments);
                    if (typeof text === 'string' && text.length >= 40 && result && typeof result === 'object' && isAntiAdblockEnabled() && !isExcludedPath()) {
                        try {
                            const pr = result.playerResponse || result;
                            const ps = pr.playabilityStatus;
                            if (pr.responseContext || ps) {
                                const vid = pr.videoDetails?.videoId || '';
                                if (vid) rot.trackVideo(vid);
                                if (ps?.status === 'OK') {
                                    rot.markPlayable(vid);
                                } else if (ps && isRecoverableJsonBlock(ps, origJsonStringify ? origJsonStringify(ps) : '')) {
                                    rot.advanceState();
                                }
                                if (rot.state === 'param_first') {
                                    const href = String(window.location?.href || '');
                                    if (pr.playerConfig?.audioConfig?.muteOnStart && (href.includes('/watch') || (pr.cards && !ps?.miniplayer))) {
                                        try { delete pr.playerConfig.audioConfig.muteOnStart; } catch {}
                                        if (Array.isArray(pr.messages) && pr.messages[0]?.youThereRenderer) {
                                            try { delete pr.messages[0].youThereRenderer; } catch {}
                                        }
                                    }
                                } else if (rot.state === 'ad_type' && pr.playerConfig?.granularVariableSpeedConfig) {
                                    pr.playerConfig.granularVariableSpeedConfig.minimumPlaybackRate = 25;
                                    pr.playerConfig.granularVariableSpeedConfig.maximumPlaybackRate = 200;
                                }
                            }
                        } catch {}
                    }
                    return result;
                };
                wrappedParse.__supratubeJsonParseTrapped = true;
                try { Object.defineProperty(window.JSON, 'parse', { value: wrappedParse, configurable: true, writable: true }); }
                catch { window.JSON.parse = wrappedParse; }
            }
        } catch {}

        // 7. Promise.prototype.then onAbnormalityDetected (WeakSet cache, inspect each fn once)
        try {
            if (window.Promise?.prototype?.then && !window.Promise.prototype.then.__supratubeAbnTrap) {
                const origThen = window.Promise.prototype.then;
                const checkedFns = typeof WeakSet === 'function' ? new WeakSet() : null;
                const blockedFns = typeof WeakSet === 'function' ? new WeakSet() : null;
                const noop = function () {};
                const wrappedThen = function (onFulfilled, onRejected) {
                    if (typeof onFulfilled === 'function') {
                        if (blockedFns?.has(onFulfilled)) {
                            return origThen.call(this, noop, onRejected);
                        }
                        if (!checkedFns?.has(onFulfilled)) {
                            checkedFns?.add(onFulfilled);
                            try {
                                if (Function.prototype.toString.call(onFulfilled).includes('onAbnormalityDetected')) {
                                    blockedFns?.add(onFulfilled);
                                    return origThen.call(this, noop, onRejected);
                                }
                            } catch {}
                        }
                    }
                    return origThen.apply(this, arguments);
                };
                wrappedThen.__supratubeAbnTrap = true;
                window.Promise.prototype.then = wrappedThen;
            }
        } catch {}

        // 8. setTimeout 17000ms -> 17ms
        try {
            if (typeof window.setTimeout === 'function' && !window.setTimeout.__supratubeTimeoutTrap) {
                const origSetTimeout = window.setTimeout;
                const wrappedTimeout = function (cb, delay) {
                    if (delay === 17000 && typeof cb === 'function') {
                        try {
                            if (Function.prototype.toString.call(cb).includes('[native code]') && isAntiAdblockEnabled()) {
                                const nextArgs = Array.prototype.slice.call(arguments);
                                nextArgs[1] = 17;
                                return origSetTimeout.apply(this, nextArgs);
                            }
                        } catch {}
                    }
                    return origSetTimeout.apply(this, arguments);
                };
                wrappedTimeout.__supratubeTimeoutTrap = true;
                window.setTimeout = wrappedTimeout;
            }
        } catch {}

        // 9. Node.prototype.appendChild about:blank iframe guard (direct fast wrapper)
        try {
            const nodeProto = window.Node?.prototype;
            if (nodeProto && typeof nodeProto.appendChild === 'function' && !nodeProto.appendChild.__supratubeIframeGuard) {
                const origAppend = nodeProto.appendChild;
                const wrappedAppend = function (node) {
                    const out = origAppend.apply(this, arguments);
                    if (out && out.tagName === 'IFRAME' && out.src === 'about:blank' && out.contentWindow) {
                        try {
                            if (typeof window.fetch === 'function') out.contentWindow.fetch = window.fetch;
                            if (window.Request) out.contentWindow.Request = window.Request;
                        } catch {}
                    }
                    return out;
                };
                wrappedAppend.__supratubeIframeGuard = true;
                nodeProto.appendChild = wrappedAppend;
            }
        } catch {}

        // 10. Disable ytcfg.data_.EXPERIMENT_FLAGS.web_streaming_watch (and keep disabled across ytcfg.set)
        try {
            const disableStreamingWatch = cfg => {
                try {
                    const flags = cfg?.data_?.EXPERIMENT_FLAGS;
                    if (flags && typeof flags === 'object' && flags.web_streaming_watch !== false) {
                        flags.web_streaming_watch = false;
                    }
                    if (cfg && typeof cfg.set === 'function' && !cfg.set.__supratubeYtcfgSetGuard) {
                        const origSet = cfg.set;
                        const wrappedSet = function () {
                            const out = origSet.apply(this, arguments);
                            try {
                                if (isAntiAdblockEnabled()) {
                                    const nextFlags = this?.data_?.EXPERIMENT_FLAGS || cfg?.data_?.EXPERIMENT_FLAGS;
                                    if (nextFlags && typeof nextFlags === 'object' && nextFlags.web_streaming_watch !== false) {
                                        nextFlags.web_streaming_watch = false;
                                    }
                                    window.__supratubeApplyPerfFlags?.();
                                }
                            } catch {}
                            return out;
                        };
                        wrappedSet.__supratubeYtcfgSetGuard = true;
                        cfg.set = wrappedSet;
                    }
                } catch {}
            };
            if (window.ytcfg) disableStreamingWatch(window.ytcfg);
            const ytcfgDesc = Object.getOwnPropertyDescriptor(window, 'ytcfg');
            if (!ytcfgDesc || ytcfgDesc.configurable !== false) {
                let _ytcfg = window.ytcfg;
                Object.defineProperty(window, 'ytcfg', {
                    configurable: true,
                    enumerable: true,
                    get() { return _ytcfg; },
                    set(v) {
                        _ytcfg = v;
                        if (isAntiAdblockEnabled()) disableStreamingWatch(v);
                    }
                });
            }
            document.addEventListener?.('DOMContentLoaded', () => {
                if (isAntiAdblockEnabled()) disableStreamingWatch(window.ytcfg);
            }, { once: true });
        } catch {}
    }

    // Early Polymer memory leak fix (OYO), ambient/animation flags, AV1-off, Watch lock release & /sw.js neutralizer
    if (!window.__supratubePolymerMemFix || !window.__supratubeResourceLockFix || !window.__supratubeShortsCodecFast || !window.__supratubeSwNeutralized) {
        try {
            const shortsBoostOn = localStorage.getItem('supratube_shorts_boost_enabled') !== '0';
            const watchBoostOn = localStorage.getItem('supratube_watch_boost_enabled') !== '0';
            const platformLiteOn = localStorage.getItem('supratube_platform_lite_enabled') !== '0';
            const isShortsPath = String(window.location?.pathname || '').startsWith('/shorts/');
            if (!window.__supratubeShortsCodecFast && (shortsBoostOn || platformLiteOn)) {
                const av1Re = /\bav01\b|av01\./i;
                const dropAv1 = type => {
                    try {
                        const platOn = typeof window.__supratubePlatformLiteEnabled === 'function'
                            ? window.__supratubePlatformLiteEnabled()
                            : (localStorage.getItem('supratube_platform_lite_enabled') !== '0');
                        const shortsOn = String(window.location?.pathname || '').startsWith('/shorts/') && (
                            typeof window.__supratubeShortsBoostEnabled === 'function'
                                ? window.__supratubeShortsBoostEnabled()
                                : (localStorage.getItem('supratube_shorts_boost_enabled') !== '0')
                        );
                        return (platOn || shortsOn) && av1Re.test(String(type || ''));
                    } catch {
                        return false;
                    }
                };
                let codecPatched = false;
                try {
                    const ms = window.MediaSource;
                    if (ms && typeof ms.isTypeSupported === 'function' && !ms.isTypeSupported.__supratubeAv1Guard) {
                        const origIsType = ms.isTypeSupported.bind(ms);
                        const wrappedIsType = function (type) {
                            if (dropAv1(type)) return false;
                            return origIsType(type);
                        };
                        wrappedIsType.__supratubeAv1Guard = true;
                        ms.isTypeSupported = wrappedIsType;
                        codecPatched = true;
                    }
                } catch {}
                try {
                    const mProto = window.HTMLMediaElement?.prototype;
                    if (mProto && typeof mProto.canPlayType === 'function' && !mProto.canPlayType.__supratubeAv1Guard) {
                        const origCanPlay = mProto.canPlayType;
                        const wrappedCanPlay = function (type) {
                            if (dropAv1(type)) return '';
                            return origCanPlay.apply(this, arguments);
                        };
                        wrappedCanPlay.__supratubeAv1Guard = true;
                        mProto.canPlayType = wrappedCanPlay;
                        codecPatched = true;
                    }
                } catch {}
                if (codecPatched) window.__supratubeShortsCodecFast = true;
            }
            if (!window.__supratubePolymerMemFix && (shortsBoostOn || watchBoostOn)) {
                const proto = window.Element?.prototype;
                const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'usePatchedLifecycles') : null;
                if (proto && (!desc || desc.configurable !== false)) {
                    const wm = new WeakMap();
                    const resetTags = new Set([
                        'yt-player-seek-continuation',
                        'yt-payments-manager',
                        'yt-visibility-monitor',
                        'yt-live-chat-replay-continuation',
                        'yt-reload-continuation',
                        'yt-timed-continuation'
                    ]);
                    const protectedTags = new Set([
                        'ytd-app',
                        'ytd-page-manager',
                        'ytd-watch-flexy',
                        'ytd-watch-grid',
                        'ytd-player',
                        'ytd-watch-metadata',
                        'ytd-shorts'
                    ]);
                    const detachedLeakTags = new Set([
                        'ytd-reel-video-renderer',
                        'ytd-rich-item-renderer',
                        'ytd-comment-thread-renderer',
                        'ytd-compact-video-renderer',
                        'ytd-video-renderer'
                    ]);
                    Object.defineProperty(proto, 'usePatchedLifecycles', {
                        configurable: true,
                        enumerable: false,
                        get() {
                            const val = wm.get(this);
                            if (val === undefined) return undefined;
                            if (val === 0) return false;
                            const tag = String(this.nodeName || '').toLowerCase();
                            if (protectedTags.has(tag)) return val;
                            if (val && detachedLeakTags.has(tag) && !this.isConnected && !this.classList?.contains?.('style-scope')) return false;
                            return val;
                        },
                        set(nv) {
                            const tag = String(this.nodeName || '').toLowerCase();
                            let nextVal = nv;
                            if (resetTags.has(tag)) nextVal = 0;
                            else if ((tag === 'yt-attributed-string' || tag === 'yt-image') && !(this.classList && this.classList.length > 0)) nextVal = 0;
                            wm.set(this, nextVal);
                        }
                    });
                    window.__supratubePolymerMemFix = true;
                }
            }
            if (platformLiteOn || (isShortsPath && shortsBoostOn) || (!isShortsPath && watchBoostOn)) {
                const perfFlags = {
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
                    web_ensure_monotonic_history_timestamps: true,
                    live_chat_web_debounce_context_menu_requests: false
                };
                const applyFlags = () => {
                    try {
                        if (window.ytcfg?.data_?.EXPERIMENT_FLAGS) Object.assign(window.ytcfg.data_.EXPERIMENT_FLAGS, perfFlags);
                        if (window.yt?.config_?.EXPERIMENT_FLAGS) Object.assign(window.yt.config_.EXPERIMENT_FLAGS, perfFlags);
                    } catch {}
                };
                window.__supratubeApplyPerfFlags = applyFlags;
                applyFlags();
                document.addEventListener?.('DOMContentLoaded', applyFlags, { once: true });
            }
            if (platformLiteOn) {
                const isPlatOn = () => {
                    try {
                        return typeof window.__supratubePlatformLiteEnabled === 'function'
                            ? Boolean(window.__supratubePlatformLiteEnabled())
                            : (localStorage.getItem('supratube_platform_lite_enabled') !== '0');
                    } catch {
                        return false;
                    }
                };
                const isTelUrl = rawUrl => {
                    if (typeof rawUrl !== 'string' || !rawUrl) return false;
                    const u = rawUrl[0] === '/' ? `https://www.youtube.com${rawUrl}` : rawUrl;
                    if (u.includes('googleads') || u.includes('doubleclick.net') || u.includes('play.google.com/log')) return true;
                    if (u.includes('youtube.com/pagead/') || u.includes('youtube.com/ptracking')) return true;
                    if (u.includes('youtube.com/youtubei/v1/log_event')) return true;
                    if (u.includes('youtube.com/api/stats/qoe') || u.includes('youtube.com/api/stats/ads')) return true;
                    return false;
                };
                if (!window.__supratubeTelemetrySilencer) {
                    let telPatched = false;
                    try {
                        const nav = window.navigator;
                        if (nav && typeof nav.sendBeacon === 'function' && !nav.sendBeacon.__supratubeTelGuard) {
                            const origBeacon = nav.sendBeacon.bind(nav);
                            const wrappedBeacon = function (url) {
                                if (isPlatOn() && isTelUrl(String(url || ''))) return true;
                                return origBeacon.apply(nav, arguments);
                            };
                            wrappedBeacon.__supratubeTelGuard = true;
                            nav.sendBeacon = wrappedBeacon;
                            telPatched = true;
                        }
                    } catch {}
                    try {
                        const xhrProto = window.XMLHttpRequest?.prototype;
                        if (xhrProto && typeof xhrProto.open === 'function' && !xhrProto.open.__supratubeTelGuard) {
                            const origOpen = xhrProto.open;
                            const wrappedOpen = function (method, url) {
                                this.__stSkipTelemetry = isPlatOn() && isTelUrl(String(url || ''));
                                return origOpen.apply(this, arguments);
                            };
                            wrappedOpen.__supratubeTelGuard = true;
                            xhrProto.open = wrappedOpen;
                            telPatched = true;
                        }
                    } catch {}
                    try {
                        if (typeof window.fetch === 'function' && !window.fetch.__supratubeTelGuard) {
                            const origFetch = window.fetch.bind(window);
                            const wrappedFetch = function (input) {
                                try {
                                    const url = typeof input === 'string' ? input : (input?.url || '');
                                    if (isPlatOn() && isTelUrl(String(url || ''))) {
                                        const emptyResp = typeof window.Response === 'function'
                                            ? new window.Response('', { status: 204 })
                                            : { ok: true, status: 204, text: async () => '', json: async () => ({}) };
                                        return Promise.resolve(emptyResp);
                                    }
                                } catch {}
                                return origFetch.apply(window, arguments);
                            };
                            wrappedFetch.__supratubeTelGuard = true;
                            window.fetch = wrappedFetch;
                            telPatched = true;
                        }
                    } catch {}
                    if (telPatched) window.__supratubeTelemetrySilencer = true;
                }
                if (!window.__supratubeComputedStyleCache && typeof window.getComputedStyle === 'function') {
                    try {
                        const origGcs = window.getComputedStyle.bind(window);
                        const wmGcs = new WeakMap();
                        const wrappedGcs = function (elem, pseudo) {
                            const ElCtor = window.Element || (typeof Element !== 'undefined' ? Element : null);
                            if (!isPlatOn() || !elem || typeof elem !== 'object' || elem.isConnected === false || (ElCtor && !(elem instanceof ElCtor)) || pseudo || arguments.length > 2) {
                                return origGcs.apply(window, arguments);
                            }
                            let cs = wmGcs.get(elem);
                            if (!cs) {
                                cs = origGcs(elem);
                                wmGcs.set(elem, cs);
                            }
                            return cs;
                        };
                        wrappedGcs.__supratubeGcsCache = true;
                        window.getComputedStyle = wrappedGcs;
                        window.__supratubeComputedStyleCache = true;
                    } catch {}
                }
                if (!window.__supratubeIdleDefer && typeof window.requestIdleCallback === 'function') {
                    try {
                        const origRic = window.requestIdleCallback.bind(window);
                        let queuedRic = [];
                        let armedRic = false;
                        let safetyRic = null;
                        const flushRic = () => {
                            if (safetyRic !== null) {
                                try { clearTimeout(safetyRic); } catch {}
                                safetyRic = null;
                            }
                            armedRic = false;
                            const batch = queuedRic;
                            queuedRic = [];
                            for (let i = 0; i < batch.length; i++) {
                                const [cb, opts] = batch[i];
                                try {
                                    if (opts !== undefined) origRic(cb, opts);
                                    else origRic(cb);
                                } catch {}
                            }
                        };
                        const wrappedRic = function (cb, opts) {
                            if (typeof cb !== 'function' || !isPlatOn() || document.readyState !== 'loading') {
                                return origRic.apply(window, arguments);
                            }
                            queuedRic.push([cb, opts]);
                            if (!armedRic) {
                                armedRic = true;
                                document.addEventListener?.('DOMContentLoaded', flushRic, { once: true });
                                safetyRic = setTimeout(flushRic, 2500);
                            }
                            return 0;
                        };
                        wrappedRic.__supratubeIdleDefer = true;
                        window.requestIdleCallback = wrappedRic;
                        window.__supratubeIdleDefer = true;
                    } catch {}
                }
            }
            if (!window.__supratubeResourceLockFix && watchBoostOn) {
                let lockPatched = false;
                try {
                    const locks = window.navigator?.locks;
                    if (locks && typeof locks.request === 'function') {
                        locks.query = () => Promise.resolve({ held: [], pending: [] });
                        locks.request = function (name, optsOrCb, maybeCb) {
                            const cb = typeof optsOrCb === 'function' ? optsOrCb : maybeCb;
                            const mode = (typeof optsOrCb === 'object' && optsOrCb?.mode) ? optsOrCb.mode : 'exclusive';
                            if (typeof cb !== 'function') return Promise.resolve();
                            return Promise.resolve().then(() => cb({ name: String(name || ''), mode }));
                        };
                        lockPatched = true;
                    }
                } catch {}
                try {
                    const idb = window.indexedDB;
                    if (idb && typeof idb.open === 'function' && !idb.open.__supratubeLockWrapped) {
                        const origOpen = idb.open;
                        const refs = [];
                        let timerId = null;
                        const toRef = db => (typeof WeakRef === 'function' ? new WeakRef(db) : { deref: () => db });
                        const scheduleRelease = () => {
                            if (timerId !== null) try { clearTimeout(timerId); } catch {}
                            timerId = setTimeout(() => {
                                timerId = null;
                                for (let i = refs.length - 1; i >= 0; i--) {
                                    const db = refs[i]?.deref?.();
                                    if (db && typeof db.close === 'function') try { db.close(); } catch {}
                                }
                                refs.length = 0;
                            }, 18000);
                        };
                        const protectedIdbRe = /ytidbmeta|player|watch|polymer|sw-cache/i;
                        const wrappedOpen = function (name) {
                            if (protectedIdbRe.test(String(name || ''))) {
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
                            window.addEventListener?.('yt-navigate-start', () => {
                                if (timerId !== null) scheduleRelease();
                            }, { passive: true });
                        } catch {}
                        wrappedOpen.__supratubeLockWrapped = true;
                        idb.open = wrappedOpen;
                        lockPatched = true;
                    }
                } catch {}
                if (lockPatched) window.__supratubeResourceLockFix = true;
            }
            if (!window.__supratubeSwNeutralized && platformLiteOn) {
                try {
                    const sw = window.navigator?.serviceWorker;
                    const isYtSw = url => String(url || '').endsWith('/sw.js');
                    if (sw && typeof sw.getRegistrations === 'function') {
                        const unreg = () => {
                            try {
                                sw.getRegistrations().then(regs => {
                                    for (let i = 0; i < regs.length; i++) {
                                        const u = regs[i]?.active?.scriptURL || regs[i]?.installing?.scriptURL || regs[i]?.waiting?.scriptURL || '';
                                        if (isYtSw(u)) regs[i].unregister().catch(() => {});
                                    }
                                }).catch(() => {});
                            } catch {}
                        };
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
                        }
                        unreg();
                        window.__supratubeSwNeutralized = true;
                    }
                } catch {}
            }
        } catch {}
    }

    if (window.__supratubeGmPolyfillReady) {
        return;
    }
    window.__supratubeGmPolyfillReady = true;

    let reqSeq = 0;
    const memStore = new Map();

    if (typeof window.GM_xmlhttpRequest !== 'function') {
        window.GM_xmlhttpRequest = function (detalles) {
            const opts = detalles || {};
            const requestId = `st_${++reqSeq}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
            const eventName = `supratube-bridge-res-${requestId}`;
            let terminado = false;
            let timer = null;

            const limpiar = () => {
                clearTimeout(timer);
                window.removeEventListener(eventName, onResp);
            };

            const onResp = ev => {
                if (terminado) return;
                terminado = true;
                limpiar();

                const payload = ev.detail || {};
                if (payload.error) {
                    if (/tiempo agotado/i.test(payload.error) && typeof opts.ontimeout === 'function') {
                        opts.ontimeout();
                    } else if (typeof opts.onerror === 'function') {
                        opts.onerror(payload);
                    }
                    return;
                }

                if (typeof opts.onload === 'function') {
                    opts.onload({
                        status: payload.status ?? 0,
                        responseText: payload.text ?? '',
                        responseBase64: payload.base64 ?? '',
                        finalUrl: payload.finalUrl || opts.url
                    });
                }
            };

            window.addEventListener(eventName, onResp);

            const timeoutMs = Number(opts.timeout) || 12000;
            timer = setTimeout(() => {
                if (terminado) return;
                terminado = true;
                limpiar();
                window.dispatchEvent(new CustomEvent('supratube-bridge-abort', { detail: { requestId } }));
                if (typeof opts.ontimeout === 'function') {
                    opts.ontimeout();
                }
            }, timeoutMs + 500);

            window.dispatchEvent(
                new CustomEvent('supratube-bridge-http', {
                    detail: {
                        requestId,
                        url: opts.url,
                        method: opts.method || 'GET',
                        headers: opts.headers ? { ...opts.headers } : {},
                        body: opts.data,
                        anonymous: Boolean(opts.anonymous),
                        responseType: opts.responseType || 'text',
                        timeout: timeoutMs
                    }
                })
            );

            return {
                abort() {
                    if (terminado) return;
                    terminado = true;
                    limpiar();
                    window.dispatchEvent(new CustomEvent('supratube-bridge-abort', { detail: { requestId } }));
                    if (typeof opts.onabort === 'function') {
                        opts.onabort();
                    }
                }
            };
        };
    }

    if (typeof window.GM_addStyle !== 'function') {
        window.GM_addStyle = function (cssText) {
            const style = document.createElement('style');
            style.textContent = String(cssText ?? '');
            const parent = document.head || document.documentElement;
            if (parent) parent.appendChild(style);
            return style;
        };
    }

    if (typeof window.GM_getValue !== 'function') {
        window.GM_getValue = function (clave, defecto) {
            try {
                const raw = localStorage.getItem(`supratube_gm_${clave}`);
                if (raw !== null) return JSON.parse(raw);
            } catch {
                // Respaldo en memoria si localStorage no está disponible.
            }
            return memStore.has(clave) ? memStore.get(clave) : defecto;
        };
    }

    if (typeof window.GM_setValue !== 'function') {
        window.GM_setValue = function (clave, valor) {
            memStore.set(clave, valor);
            try {
                localStorage.setItem(`supratube_gm_${clave}`, JSON.stringify(valor));
            } catch {
                // Ignorar error de cuota o almacenamiento privado.
            }
        };
    }

    if (!window.__supratubeAudioTap && typeof MediaSource === 'function' && typeof SourceBuffer === 'function') {
        const MAX_TAP_BYTES = 14 * 1024 * 1024;
        const entries = [];
        const sbMap = new WeakMap();
        let entrySeq = 0;
        let segSeq = 0;
        let totalTapBytes = 0;

        const getCurVid = () => {
            try {
                const href = String(window.location?.href || '');
                const u = new URL(href);
                if (u.searchParams.get('v')) return u.searchParams.get('v');
                const m = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{6,})/);
                if (m) return m[1];
            } catch {}
            return '';
        };

        const snapshotBuffered = tr => {
            const out = [];
            try {
                const len = Number(tr?.length) || 0;
                for (let i = 0; i < len; i++) {
                    out.push([Number(tr.start(i)) || 0, Number(tr.end(i)) || 0]);
                }
            } catch {}
            return out;
        };

        const diffBuffered = (before, after) => {
            let best = null;
            for (let i = 0; i < after.length; i++) {
                let s = after[i][0];
                let e = after[i][1];
                let chunks = [[s, e]];
                for (let j = 0; j < before.length; j++) {
                    const bs = before[j][0];
                    const be = before[j][1];
                    const next = [];
                    for (let k = 0; k < chunks.length; k++) {
                        const [cs, ce] = chunks[k];
                        if (be <= cs || bs >= ce) {
                            next.push([cs, ce]);
                        } else {
                            if (bs > cs) next.push([cs, Math.min(bs, ce)]);
                            if (be < ce) next.push([Math.max(be, cs), ce]);
                        }
                    }
                    chunks = next;
                }
                for (let k = 0; k < chunks.length; k++) {
                    const [cs, ce] = chunks[k];
                    const dur = ce - cs;
                    if (dur >= 0.35 && (!best || dur > best.end - best.start)) {
                        best = { start: +cs.toFixed(3), end: +ce.toFixed(3) };
                    }
                }
            }
            return best;
        };

        const readU32 = (u8, off) =>
            (((u8[off] << 24) >>> 0) + ((u8[off + 1] << 16) >>> 0) + (u8[off + 2] << 8) + u8[off + 3]) >>> 0;

        const boxTag = (u8, off) =>
            String.fromCharCode(u8[off], u8[off + 1], u8[off + 2], u8[off + 3]);

        const scanMp4Boxes = (u8, start, end, onBox) => {
            let off = start;
            while (off + 8 <= end) {
                let sz = readU32(u8, off);
                const tag = boxTag(u8, off + 4);
                let hdr = 8;
                if (sz === 1) {
                    if (off + 16 > end) break;
                    sz = readU32(u8, off + 8) * 4294967296 + readU32(u8, off + 12);
                    hdr = 16;
                } else if (sz === 0) {
                    sz = end - off;
                }
                if (sz < hdr || off + sz > end) break;
                const stop = onBox(tag, off, off + hdr, off + sz);
                if (stop === true) return true;
                off += sz;
            }
            return false;
        };

        const parseMp4Timescale = u8 => {
            if (!u8 || u8.length < 24) return 0;
            let found = 0;
            const walk = (s, e) => {
                scanMp4Boxes(u8, s, e, (tag, _bs, ps, pe) => {
                    if (tag === 'mdhd' && ps + 16 <= pe) {
                        const ver = u8[ps];
                        const tsOff = ver === 1 ? ps + 20 : ps + 12;
                        if (tsOff + 4 <= pe) {
                            const ts = readU32(u8, tsOff);
                            if (ts > 0) {
                                found = ts;
                                return true;
                            }
                        }
                    } else if (tag === 'moov' || tag === 'trak' || tag === 'mdia') {
                        walk(ps, pe);
                        if (found > 0) return true;
                    }
                    return false;
                });
            };
            walk(0, u8.length);
            return found;
        };

        const parseMp4TfdtSec = (u8, timescale = 48000) => {
            if (!u8 || u8.length < 24 || !timescale) return null;
            let found = null;
            const walk = (s, e) => {
                scanMp4Boxes(u8, s, e, (tag, _bs, ps, pe) => {
                    if (tag === 'tfdt' && ps + 8 <= pe) {
                        const ver = u8[ps];
                        const val = ver === 1 && ps + 12 <= pe
                            ? readU32(u8, ps + 4) * 4294967296 + readU32(u8, ps + 8)
                            : readU32(u8, ps + 4);
                        found = +(val / timescale).toFixed(3);
                        return true;
                    } else if (tag === 'moof' || tag === 'traf') {
                        walk(ps, pe);
                        if (found !== null) return true;
                    }
                    return false;
                });
            };
            walk(0, u8.length);
            return found;
        };

        const splitMp4InitAndMedia = u8 => {
            if (!u8 || u8.length < 16) return null;
            let sawMoov = false;
            let initEnd = 0;
            let hasInitTag = false;
            scanMp4Boxes(u8, 0, u8.length, (tag, bs, _ps, pe) => {
                if (tag === 'ftyp' || tag === 'moov') {
                    hasInitTag = true;
                    if (tag === 'moov') sawMoov = true;
                    initEnd = pe;
                    return false;
                }
                if (hasInitTag && (tag === 'styp' || tag === 'sidx' || tag === 'moof' || tag === 'mdat' || tag === 'emsg')) {
                    if (initEnd === 0) initEnd = bs;
                    return true;
                }
                return true;
            });
            if (!sawMoov || initEnd <= 0) return null;
            return {
                init: u8.slice(0, initEnd),
                media: initEnd < u8.length ? u8.slice(initEnd) : null
            };
        };

        const readEbmlVint = (u8, off) => {
            if (off >= u8.length) return null;
            const first = u8[off];
            if (!first) return null;
            let len = 1;
            let mask = 0x80;
            while (len <= 8 && (first & mask) === 0) {
                mask >>= 1;
                len++;
            }
            if (len > 8 || off + len > u8.length) return null;
            let val = first & (mask - 1);
            let allOnes = (first & (mask - 1)) === (mask - 1);
            for (let i = 1; i < len; i++) {
                val = val * 256 + u8[off + i];
                if (u8[off + i] !== 0xff) allOnes = false;
            }
            return { len, value: allOnes ? -1 : val };
        };

        const readEbmlId = (u8, off) => {
            if (off >= u8.length) return null;
            const first = u8[off];
            if (!first) return null;
            let len = 1;
            let mask = 0x80;
            while (len <= 4 && (first & mask) === 0) {
                mask >>= 1;
                len++;
            }
            if (len > 4 || off + len > u8.length) return null;
            let id = 0;
            for (let i = 0; i < len; i++) id = id * 256 + u8[off + i];
            return { len, id };
        };

        const readUintBE = (u8, off, len) => {
            let v = 0;
            for (let i = 0; i < len; i++) v = v * 256 + u8[off + i];
            return v;
        };

        const parseWebmTimecodeScale = u8 => {
            if (!u8 || u8.length < 8) return 1000000;
            for (let i = 0; i + 4 < Math.min(u8.length, 4096); i++) {
                if (u8[i] === 0x2a && u8[i + 1] === 0xd7 && u8[i + 2] === 0xb1) {
                    const sz = readEbmlVint(u8, i + 3);
                    if (sz && sz.value >= 1 && sz.value <= 8 && i + 3 + sz.len + sz.value <= u8.length) {
                        const val = readUintBE(u8, i + 3 + sz.len, sz.value);
                        if (val > 0) return val;
                    }
                }
            }
            return 1000000;
        };

        const findWebmClusterOffset = u8 => {
            if (!u8 || u8.length < 4) return -1;
            for (let i = 0; i + 4 <= u8.length; i++) {
                if (u8[i] === 0x1f && u8[i + 1] === 0x43 && u8[i + 2] === 0xb6 && u8[i + 3] === 0x75) {
                    return i;
                }
            }
            return -1;
        };

        const parseWebmClusterStartSec = (u8, tcScale = 1000000) => {
            const cOff = findWebmClusterOffset(u8);
            if (cOff < 0) return null;
            const cSz = readEbmlVint(u8, cOff + 4);
            if (!cSz) return null;
            let p = cOff + 4 + cSz.len;
            const limit = Math.min(u8.length, p + 64);
            while (p + 2 < limit) {
                const eid = readEbmlId(u8, p);
                if (!eid) break;
                const esz = readEbmlVint(u8, p + eid.len);
                if (!esz || esz.value < 0) break;
                const dataStart = p + eid.len + esz.len;
                if (eid.id === 0xe7 && esz.value <= 8 && dataStart + esz.value <= u8.length) {
                    const rawTc = readUintBE(u8, dataStart, esz.value);
                    return +((rawTc * tcScale) / 1e9).toFixed(3);
                }
                p = dataStart + esz.value;
            }
            return null;
        };

        const concatU8 = list => {
            let total = 0;
            for (let i = 0; i < list.length; i++) total += list[i].byteLength;
            const out = new Uint8Array(total);
            let off = 0;
            for (let i = 0; i < list.length; i++) {
                out.set(list[i], off);
                off += list[i].byteLength;
            }
            return out;
        };

        const evictIfNeeded = () => {
            while (totalTapBytes > MAX_TAP_BYTES) {
                let oldestEntry = null;
                for (let i = 0; i < entries.length; i++) {
                    const ent = entries[i];
                    if (!ent.segments.length) continue;
                    if (!oldestEntry || ent.segments[0].seq < oldestEntry.segments[0].seq) {
                        oldestEntry = ent;
                    }
                }
                if (!oldestEntry) break;
                const dropped = oldestEntry.segments.shift();
                if (dropped?.bytes) totalTapBytes -= dropped.bytes.byteLength;
            }
        };

        const origAddSourceBuffer = MediaSource.prototype.addSourceBuffer;
        const origAppendBuffer = SourceBuffer.prototype.appendBuffer;
        const origAbort = SourceBuffer.prototype.abort;

        MediaSource.prototype.addSourceBuffer = function (mimeType) {
            const sb = origAddSourceBuffer.apply(this, arguments);
            if (sb && /^audio\//i.test(String(mimeType || ''))) {
                const entry = {
                    id: ++entrySeq,
                    sb,
                    mimeType: String(mimeType || ''),
                    isMp4: /mp4/i.test(String(mimeType || '')),
                    isWebm: /webm/i.test(String(mimeType || '')),
                    timescale: 48000,
                    timecodeScale: 1000000,
                    initSeg: null,
                    pendingChunks: [],
                    pendingBytes: 0,
                    lastBefore: [],
                    lastAppendTs: 0,
                    videoId: getCurVid(),
                    segments: [],
                    boundEnd: false
                };
                entries.push(entry);
                if (entries.length > 16) {
                    const gone = entries.shift();
                    for (let i = 0; i < gone.segments.length; i++) {
                        totalTapBytes -= gone.segments[i].bytes?.byteLength || 0;
                    }
                }
                sbMap.set(sb, entry);
            }
            return sb;
        };

        if (typeof origAbort === 'function') {
            SourceBuffer.prototype.abort = function () {
                const entry = sbMap.get(this);
                if (entry) {
                    entry.pendingChunks = [];
                    entry.pendingBytes = 0;
                }
                return origAbort.apply(this, arguments);
            };
        }

        SourceBuffer.prototype.appendBuffer = function (data) {
            const entry = sbMap.get(this);
            if (!window.__supratubeManualAiActive) {
                let skipTap = false;
                try {
                    const platOn = typeof window.__supratubePlatformLiteEnabled === 'function'
                        ? window.__supratubePlatformLiteEnabled()
                        : (localStorage.getItem('supratube_platform_lite_enabled') !== '0');
                    if (platOn) {
                        skipTap = true;
                    } else if (String(window.location?.pathname || '').startsWith('/shorts/')) {
                        skipTap = typeof window.__supratubeShortsBoostEnabled === 'function'
                            ? window.__supratubeShortsBoostEnabled()
                            : (localStorage.getItem('supratube_shorts_boost_enabled') !== '0');
                    }
                } catch {}
                if (skipTap) {
                    if (entry && !entry.initSeg && data && (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) && data.byteLength >= 16) {
                        try {
                            const view = data instanceof ArrayBuffer
                                ? new Uint8Array(data)
                                : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
                            if (entry.isMp4) {
                                const split = splitMp4InitAndMedia(view);
                                if (split?.init) {
                                    entry.initSeg = split.init;
                                    const ts = parseMp4Timescale(split.init);
                                    if (ts > 0) entry.timescale = ts;
                                    entry.videoId = getCurVid() || entry.videoId;
                                }
                            } else if (entry.isWebm && view[0] === 0x1a && view[1] === 0x45 && view[2] === 0xdf && view[3] === 0xa3) {
                                const cOff = findWebmClusterOffset(view);
                                const initSlice = cOff > 0 ? view.slice(0, cOff) : view.slice(0);
                                entry.initSeg = initSlice;
                                entry.timecodeScale = parseWebmTimecodeScale(initSlice);
                                entry.videoId = getCurVid() || entry.videoId;
                            }
                        } catch {}
                    }
                    return origAppendBuffer.apply(this, arguments);
                }
            }
            if (entry && data && (data instanceof ArrayBuffer || ArrayBuffer.isView(data))) {
                try {
                    const copy = data instanceof ArrayBuffer
                        ? new Uint8Array(data.slice(0))
                        : new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
                    if (!entry.pendingChunks.length) {
                        entry.lastBefore = snapshotBuffered(this.buffered);
                    }
                    entry.videoId = getCurVid() || entry.videoId;
                    entry.lastAppendTs = Date.now();

                    let mediaPart = copy;
                    if (entry.isMp4 && copy.length >= 16) {
                        const split = splitMp4InitAndMedia(copy);
                        if (split) {
                            entry.initSeg = split.init;
                            const ts = parseMp4Timescale(split.init);
                            if (ts > 0) entry.timescale = ts;
                            mediaPart = split.media;
                        }
                    } else if (entry.isWebm && copy.length >= 8 && copy[0] === 0x1a && copy[1] === 0x45 && copy[2] === 0xdf && copy[3] === 0xa3) {
                        const cOff = findWebmClusterOffset(copy);
                        const initSlice = cOff > 0 ? copy.slice(0, cOff) : copy;
                        entry.initSeg = initSlice;
                        entry.timecodeScale = parseWebmTimecodeScale(initSlice);
                        mediaPart = cOff > 0 ? copy.slice(cOff) : null;
                    }

                    if (mediaPart && mediaPart.byteLength > 0) {
                        entry.pendingChunks.push(mediaPart);
                        entry.pendingBytes += mediaPart.byteLength;
                    }

                    if (!entry.boundEnd && typeof this.addEventListener === 'function') {
                        entry.boundEnd = true;
                        this.addEventListener('updateend', () => {
                            try {
                                if (!entry.pendingChunks.length) return;
                                const after = snapshotBuffered(entry.sb.buffered);
                                const added = diffBuffered(entry.lastBefore || [], after);
                                const merged = concatU8(entry.pendingChunks);
                                let startSec = added?.start ?? null;
                                let endSec = added?.end ?? null;
                                if (startSec === null && entry.pendingBytes >= 24576) {
                                    const containerStart = entry.isMp4
                                        ? parseMp4TfdtSec(merged, entry.timescale)
                                        : (entry.isWebm ? parseWebmClusterStartSec(merged, entry.timecodeScale) : null);
                                    if (containerStart !== null) {
                                        startSec = containerStart;
                                        endSec = +(containerStart + 10).toFixed(3);
                                    }
                                }
                                if (startSec !== null && endSec !== null && endSec - startSec >= 0.35 && entry.initSeg) {
                                    const seg = {
                                        seq: ++segSeq,
                                        videoId: entry.videoId || getCurVid(),
                                        startSec,
                                        endSec,
                                        bytes: merged,
                                        initSeg: entry.initSeg,
                                        mimeType: entry.mimeType
                                    };
                                    entry.pendingChunks = [];
                                    entry.pendingBytes = 0;
                                    entry.lastBefore = after;
                                    entry.segments.push(seg);
                                    totalTapBytes += merged.byteLength;
                                    evictIfNeeded();
                                    window.dispatchEvent(new CustomEvent('supratube-audio-segment', {
                                        detail: { videoId: seg.videoId, seq: seg.seq, startSec: seg.startSec, endSec: seg.endSec }
                                    }));
                                } else if (!added && entry.pendingBytes > 512 * 1024) {
                                    entry.pendingChunks = [];
                                    entry.pendingBytes = 0;
                                    entry.lastBefore = after;
                                }
                            } catch {}
                        }, { passive: true });
                    }
                } catch {}
            }
            return origAppendBuffer.apply(this, arguments);
        };

        const rangesOverlap = (rangesA, rangesB) => {
            for (let i = 0; i < rangesA.length; i++) {
                const [sA, eA] = rangesA[i];
                for (let j = 0; j < rangesB.length; j++) {
                    const [sB, eB] = rangesB[j];
                    if (Math.min(eA, eB) - Math.max(sA, sB) >= 0.5) return true;
                }
            }
            return false;
        };

        window.__supratubeAudioTap = {
            installed: true,
            getSegments(videoId, videoEl) {
                const out = [];
                const targetVid = String(videoId || '');
                for (let i = 0; i < entries.length; i++) {
                    const ent = entries[i];
                    for (let j = 0; j < ent.segments.length; j++) {
                        const seg = ent.segments[j];
                        if (!seg.initSeg || !seg.bytes?.byteLength) continue;
                        if (targetVid && seg.videoId === targetVid) out.push(seg);
                    }
                }
                if (!out.length && targetVid) {
                    const vBuf = snapshotBuffered(videoEl?.buffered);
                    const now = Date.now();
                    let bestEntry = null;
                    for (let i = entries.length - 1; i >= 0; i--) {
                        const ent = entries[i];
                        if (!ent.segments.length) continue;
                        if (ent.videoId && ent.videoId !== targetVid) continue;
                        if (now - ent.lastAppendTs > 15000 && vBuf.length === 0) continue;
                        const sbBuf = snapshotBuffered(ent.sb?.buffered);
                        if (!vBuf.length || !sbBuf.length || rangesOverlap(vBuf, sbBuf)) {
                            bestEntry = ent;
                            break;
                        }
                    }
                    if (bestEntry) {
                        for (let j = 0; j < bestEntry.segments.length; j++) {
                            const seg = bestEntry.segments[j];
                            if (seg.videoId && seg.videoId !== targetVid) continue;
                            if (seg.initSeg && seg.bytes?.byteLength) out.push(seg);
                        }
                    }
                }
                return out.sort((a, b) => a.startSec - b.startSec);
            },
            clearVideo(videoId) {
                const targetVid = String(videoId || '');
                for (let i = 0; i < entries.length; i++) {
                    const ent = entries[i];
                    const kept = [];
                    for (let j = 0; j < ent.segments.length; j++) {
                        const seg = ent.segments[j];
                        if (!targetVid || seg.videoId === targetVid) {
                            totalTapBytes -= seg.bytes?.byteLength || 0;
                        } else {
                            kept.push(seg);
                        }
                    }
                    ent.segments = kept;
                }
            },
            getStats() {
                return { totalTapBytes, entryCount: entries.length };
            }
        };
    }
})();
