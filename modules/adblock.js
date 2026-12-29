import { AD_PRUNE_KEYS, AD_RENDERER_KEYS, SKIP_SELECTORS, ENFORCEMENT_SELS, ENFORCEMENT_OBJ_KEYS } from './config.js';

const API_PRUNE_RE = /\/youtubei\/v1\/(player|next|get_watch|reel\/reel_item_watch|reel\/reel_watch_sequence)/;
const API_FAST_SKIP_RE = /\/youtubei\/v1\/(reel\/reel_item_watch|reel\/reel_watch_sequence|next)/;
const AD_PAYLOAD_FAST_RE = /adPlacements|playerAds|adSlots|adBreakHeartbeatParams|adSlotRenderer|displayAdRenderer|promotedSparkles|inFeedAdLayout|actionCompanionAdRenderer|videoMastheadAdV3Renderer|promotedVideoRenderer|searchPyvRenderer|bannerPromoRenderer|mealbarPromoRenderer|statementBannerRenderer|brandVideoSingletonRenderer|enforcementMessageViewModel|upsellDialogRenderer|adClientParams|openPopupAction|showDialogCommand|modalWithTitleAndButtonRenderer|enforcement|interstitial|youThereRenderer/;
const ANTI_ADBLOCK_TEXT_RE = /bloqueador(?:es)?\s+de\s+anuncios|infringen\s+las\s+condiciones|cu[aá]l\s+de\s+estas\s+extensiones\s+tiene|no\s+ejecutar\s+en\s+p[aá]ginas\s+de\s+este\s+sitio|permitir\s+anuncios\s+de\s+youtube|reproductor\s+de\s+video\s+se\s+bloquear[aá]|el\s+v[ií]deo\s+se\s+interrumpe|v[ií]deo\s+se\s+interrumpe|ad\s*blocker|which\s+of\s+these\s+extensions\s+do\s+you\s+have|allow\s+youtube\s+ads|violates?\s+youtube'?s\s+terms|video\s+player\s+will\s+be\s+blocked|experiencing\s+interruptions|ublock\s+origin[\s\S]{0,80}adblock|adblock\s+plus[\s\S]{0,80}ublock|блокировщик|广告拦截|help\.youtube\.com\/answer\/14746816|support\.google\.com\/youtube\/answer\/3037019|hubo\s+un\s+problema[\s\S]{0,40}vuelve\s+a\s+intentarlo|something\s+went\s+wrong[\s\S]{0,40}try\s+again\s+later|answer\/3037019/i;
const YOU_THERE_TEXT_RE = /sigues\s+ah[ií]|seguir\s+viendo|continue\s+watching|video\s+paused|v[ií]deo\s+en\s+pausa|still\s+watching|are\s+you\s+still\s+there|вы\s+ещ[её]\s+здесь|还在观看|視聴を続けますか/i;
const SOFT_BLOCK_ERROR_RE = /hubo\s+un\s+problema[\s\S]{0,40}vuelve\s+a\s+intentarlo|something\s+went\s+wrong[\s\S]{0,40}try\s+again\s+later|answer\/3037019/i;
const EXCLUDED_PLAYABILITY_STATUSES = new Set([
    'LOGIN_REQUIRED',
    'CONTENT_CHECK_REQUIRED',
    'AGE_CHECK_REQUIRED',
    'AGE_VERIFICATION_REQUIRED'
]);
const ROT_STATES = Object.freeze(['param_first', 'oaeb', 'param_second', 'pyv', 'client_screen', 'ad_type', 'none']);
const ROT_PARAMS = new Set(['eAFgAQ', 'oAEBogYBLg', '8AUB']);
const FINAL_RELOAD_COOLDOWN_MS = 2600;
const NATIVE_JSON_PARSE = typeof JSON?.parse === 'function' ? JSON.parse.bind(JSON) : null;
const NATIVE_JSON_STRINGIFY = typeof JSON?.stringify === 'function' ? JSON.stringify.bind(JSON) : null;

let _origVisibilityDesc = null;
function captureVisibilityDesc(win) {
    if (_origVisibilityDesc !== null) return _origVisibilityDesc;
    try {
        const docProto = win?.Document?.prototype || (typeof Document !== 'undefined' ? Document.prototype : null);
        _origVisibilityDesc = (docProto && Object.getOwnPropertyDescriptor(docProto, 'visibilityState')) || undefined;
    } catch {
        _origVisibilityDesc = undefined;
    }
    return _origVisibilityDesc;
}

function patchVisibilityVisible(win) {
    try {
        const doc = win?.document;
        if (!doc) return;
        captureVisibilityDesc(win);
        Object.defineProperty(doc, 'visibilityState', {
            get: () => 'visible',
            configurable: true
        });
    } catch {}
}

function restoreVisibility(win) {
    try {
        const doc = win?.document;
        const desc = captureVisibilityDesc(win);
        if (doc && desc) {
            Object.defineProperty(doc, 'visibilityState', desc);
        }
    } catch {}
}

export function resolveAdBlockEnabled(settings) {
    if (settings && typeof settings === 'object') {
        if (settings.enabled === false) return false;
        if ('adSkip' in settings) return settings.adSkip !== false;
        if ('antiAdblock' in settings) return settings.antiAdblock !== false;
    }
    return true;
}

export function getAntiAdblockRotator(win = typeof window !== 'undefined' ? window : null) {
    if (!win) {
        return {
            state: 'param_first',
            stickyState: '',
            lastVideoId: '',
            lastAdvanceAt: 0,
            lastReloadAt: 0,
            reloadCountForVid: 0,
            stallDetected: false,
            zeroBufVid: '',
            zeroBufSince: 0,
            finalReloadedVids: new Set(),
            confirmKey: '',
            confirmCount: 0,
            trackVideo() {},
            advanceState() { return 'none'; },
            markPlayable() {},
            restoreVisibility() {},
            disable() {}
        };
    }
    if (!win.__supratubeAntiAdblockRot) {
        const rot = {
            state: 'param_first',
            stickyState: '',
            lastVideoId: '',
            lastAdvanceAt: 0,
            lastReloadAt: 0,
            reloadCountForVid: 0,
            stallDetected: false,
            zeroBufVid: '',
            zeroBufSince: 0,
            finalReloadedVids: new Set(),
            confirmKey: '',
            confirmCount: 0,
            trackVideo(vid) {
                const clean = String(vid || '').trim();
                if (!clean || clean === rot.lastVideoId) return;
                rot.lastVideoId = clean;
                rot.reloadCountForVid = 0;
                rot.lastAdvanceAt = 0;
                rot.lastReloadAt = 0;
                rot.stallDetected = false;
                rot.zeroBufVid = '';
                rot.zeroBufSince = 0;
                rot.confirmKey = '';
                rot.confirmCount = 0;
                rot.state = rot.stickyState || 'param_first';
            },
            advanceState(now = Date.now()) {
                if (!rot.state || !ROT_STATES.includes(rot.state)) rot.state = 'param_first';
                if (rot.state === 'none') return rot.state;
                if (now - rot.lastAdvanceAt < 1400) return rot.state;
                rot.lastAdvanceAt = now;
                const prev = rot.state;
                const idx = ROT_STATES.indexOf(rot.state);
                const nextIdx = idx < 0 ? 0 : Math.min(ROT_STATES.length - 1, idx + 1);
                rot.state = ROT_STATES[nextIdx];
                if (rot.stickyState === prev) rot.stickyState = '';
                if (rot.state === 'none') restoreVisibility(win);
                return rot.state;
            },
            markPlayable(vid = '') {
                if (vid && rot.lastVideoId && vid !== rot.lastVideoId) return;
                rot.stallDetected = false;
                rot.zeroBufVid = '';
                rot.zeroBufSince = 0;
                if (rot.state && rot.state !== 'none' && rot.state !== 'ad_type') {
                    rot.stickyState = rot.state;
                }
            },
            restoreVisibility() {
                restoreVisibility(win);
            },
            disable() {
                rot.state = 'none';
                rot.stallDetected = false;
                restoreVisibility(win);
            }
        };
        win.__supratubeAntiAdblockRot = rot;
    } else {
        const rot = win.__supratubeAntiAdblockRot;
        if (!rot.finalReloadedVids || typeof rot.finalReloadedVids.has !== 'function') {
            rot.finalReloadedVids = new Set();
        }
        if (typeof rot.stallDetected !== 'boolean') rot.stallDetected = false;
        if (typeof rot.zeroBufVid !== 'string') rot.zeroBufVid = '';
        if (typeof rot.zeroBufSince !== 'number') rot.zeroBufSince = 0;
        if (typeof rot.confirmKey !== 'string') rot.confirmKey = '';
        if (typeof rot.confirmCount !== 'number') rot.confirmCount = 0;
        if (!rot.state || !ROT_STATES.includes(rot.state)) {
            rot.state = rot.stickyState || 'param_first';
        }
        if (typeof rot.restoreVisibility !== 'function') {
            rot.restoreVisibility = () => restoreVisibility(win);
        }
        if (typeof rot.disable !== 'function') {
            rot.disable = () => {
                rot.state = 'none';
                rot.stallDetected = false;
                restoreVisibility(win);
            };
        }
    }
    return win.__supratubeAntiAdblockRot;
}

function appendReloadXhr(cpc) {
    if (!cpc || typeof cpc !== 'object') return;
    if (typeof cpc.referer === 'string' && !cpc.referer.endsWith('#reloadxhr')) {
        cpc.referer += '#reloadxhr';
    }
    cpc.lactMilliseconds = String(Date.now());
}

export function transformPlayerPayload(msg, state, { inPlaylist = false } = {}) {
    if (!msg || typeof msg !== 'object' || !msg.context?.client) return false;
    if (msg.createCommentParams) return false;
    if (!state || state === 'none') return false;
    const nested = Boolean(msg.playerRequest && typeof msg.playerRequest === 'object');
    const pc = nested ? msg.playerRequest.playbackContext : msg.playbackContext;
    if (!pc || typeof pc !== 'object') return false;
    if ('vis' in pc || 'lactMilliseconds' in pc) return false;

    for (const target of [msg, msg.playerRequest, pc]) {
        if (target && ROT_PARAMS.has(target.params)) {
            try { delete target.params; } catch {}
        }
    }
    if (pc.adPlaybackContext && typeof pc.adPlaybackContext === 'object') {
        try {
            delete pc.adPlaybackContext.pyv;
            if (pc.adPlaybackContext.adType === 'AD_TYPE_INSTREAM') delete pc.adPlaybackContext.adType;
            if (Object.keys(pc.adPlaybackContext).length === 0) delete pc.adPlaybackContext;
        } catch {}
    }

    const putParams = val => {
        if (nested) msg.playerRequest.params = val;
        else msg.params = val;
        pc.params = val;
    };

    try {
        if (msg.context.client.configInfo && 'appInstallData' in msg.context.client.configInfo) {
            delete msg.context.client.configInfo.appInstallData;
        }
    } catch {}

    const isYahi = typeof msg.params === 'string' && msg.params.startsWith('YAHI');
    const cpc = pc.contentPlaybackContext;
    if (state === 'param_first') {
        if (isYahi) return false;
        putParams('eAFgAQ');
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'oaeb') {
        if (isYahi) return false;
        putParams('oAEBogYBLg');
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'param_second') {
        if (isYahi) return false;
        putParams('8AUB');
        if (!inPlaylist && msg.context.client.clientName === 'WEB') {
            msg.context.client.clientScreen = 'CHANNEL';
        }
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'pyv') {
        pc.adPlaybackContext = { ...(pc.adPlaybackContext || {}), pyv: true };
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'client_screen') {
        if (!inPlaylist && msg.context.client.clientName === 'WEB') {
            msg.context.client.clientScreen = 'CHANNEL';
        }
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'ad_type') {
        pc.adPlaybackContext = { ...(pc.adPlaybackContext || {}), adType: 'AD_TYPE_INSTREAM' };
        appendReloadXhr(cpc);
        return true;
    }
    return false;
}

export function isRecoverablePlayabilityBlock(playabilityStatus, errText = '') {
    const status = String(playabilityStatus?.status || '');
    const errScreen = playabilityStatus?.errorScreen;
    if (EXCLUDED_PLAYABILITY_STATUSES.has(status)) return false;
    if (errScreen?.playerCaptchaViewModel) return false;
    const raw = String(errText || '');
    if (raw.includes('answer/2802245') || raw.includes('playerCaptchaViewModel')) return false;
    if (status === 'UNPLAYABLE') return true;
    return SOFT_BLOCK_ERROR_RE.test(raw) || ANTI_ADBLOCK_TEXT_RE.test(raw);
}

function isAdBlockActive(win, parseFn = NATIVE_JSON_PARSE) {
    try {
        const raw = win?.document?.documentElement?.dataset?.supratubeSettings;
        if (raw && typeof parseFn === 'function') {
            return resolveAdBlockEnabled(parseFn(raw));
        }
    } catch {}
    try {
        if (win?.localStorage?.getItem?.('supratube_enabled') === '0') return false;
        return win?.localStorage?.getItem?.('supratube_ad_skip_enabled') !== '0';
    } catch {
        return true;
    }
}

function inPlaylistFromContext(msg, win) {
    try {
        if (msg && (msg.playlistId || msg.playerRequest?.playlistId)) return true;
        const search = String(win?.location?.search || '');
        if (search && search.includes('list=')) return true;
    } catch {}
    return false;
}

function isRotationExcludedPath(win) {
    const path = String(win?.location?.pathname || '');
    const href = String(win?.location?.href || '');
    return path.startsWith('/shorts/') || path.startsWith('/tv') || href.includes('youtube.com/tv');
}
const UNSAFE_ENFORCE_BTN_RE = /permitir|allow|actualizar|refresh|continuar|continue/i;
const SAFE_CLOSE_LABEL_RE = /cerrar|close/i;
const ENFORCE_HINT_RE = /enforcement|adblock|bkaEnforcement|14746816|3037019/i;
const ENFORCE_JSON_FAST_RE = /nforcement|dBlock|bkaEnforcement|14746816/;
const SUPPORTED_POPUP_KILL_RE = /(adblock|enforcement|bka|ad_?block|survey|offers?|upgrade)/i;
const PLAYER_ERR_SELS = new Set(['yt-playability-error-supported-renderers', 'yt-player-error-message-renderer']);

export function isAntiAdblockText(rawText) {
    return ANTI_ADBLOCK_TEXT_RE.test(String(rawText || ''));
}

function isEnforcementAction(action, stringifyFn = NATIVE_JSON_STRINGIFY) {
    if (!action || typeof action !== 'object') return false;
    const popup = action.openPopupAction?.popup || action.showDialogCommand?.dialog || action.modalWithTitleAndButtonRenderer;
    if (!popup || typeof popup !== 'object') return false;
    for (let i = 0; i < ENFORCEMENT_OBJ_KEYS.length; i++) {
        if (ENFORCEMENT_OBJ_KEYS[i] in popup) return true;
    }
    if (popup.confirmDialogRenderer || popup.dialogViewModel || popup.enforcementMessageViewModel) {
        try {
            const fn = stringifyFn || NATIVE_JSON_STRINGIFY;
            const s = typeof fn === 'function' ? fn(popup).slice(0, 2500) : '';
            if (ENFORCE_HINT_RE.test(s) || ANTI_ADBLOCK_TEXT_RE.test(s)) return true;
        } catch {}
    }
    return false;
}

export function stripEnforcementPayload(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 14) return false;
    let changed = false;
    if (Array.isArray(obj)) {
        for (let i = obj.length - 1; i >= 0; i--) {
            if (isEnforcementAction(obj[i])) {
                try {
                    obj.splice(i, 1);
                    changed = true;
                } catch {}
                continue;
            }
            if (stripEnforcementPayload(obj[i], depth + 1)) changed = true;
        }
        return changed;
    }
    for (let i = 0; i < ENFORCEMENT_OBJ_KEYS.length; i++) {
        const k = ENFORCEMENT_OBJ_KEYS[i];
        if (k in obj) {
            try {
                delete obj[k];
                changed = true;
            } catch {}
        }
    }
    try {
        const mr = obj.auxiliaryUi?.messageRenderers;
        if (mr) {
            if ('upsellDialogRenderer' in mr) {
                delete mr.upsellDialogRenderer;
                changed = true;
            }
            for (let i = 0; i < ENFORCEMENT_OBJ_KEYS.length; i++) {
                const k = ENFORCEMENT_OBJ_KEYS[i];
                if (k in mr) {
                    delete mr[k];
                    changed = true;
                }
            }
        }
    } catch {}
    if (Array.isArray(obj.actions)) {
        const before = obj.actions.length;
        const nextActions = obj.actions.filter(a => !isEnforcementAction(a));
        if (nextActions.length !== before) {
            try {
                obj.actions = nextActions;
                changed = true;
            } catch {}
        }
    }
    if (Array.isArray(obj.entries) && obj.entries.length) {
        for (let n = obj.entries.length - 1; n >= 0; n--) {
            if (obj.entries[n]?.command?.reelWatchEndpoint?.adClientParams?.isAd === true) {
                try { obj.entries.splice(n, 1); } catch {}
            }
        }
    }
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
        const val = obj[keys[i]];
        if (val && typeof val === 'object') {
            if (stripEnforcementPayload(val, depth + 1)) changed = true;
        }
    }
    return changed;
}

export function isAdItem(it) {
    if (!it || typeof it !== 'object') return false;
    for (let i = 0; i < AD_RENDERER_KEYS.length; i++) {
        if (AD_RENDERER_KEYS[i] in it) return true;
    }
    const wrap = it.richItemRenderer && it.richItemRenderer.content;
    if (wrap && typeof wrap === 'object') {
        for (let i = 0; i < AD_RENDERER_KEYS.length; i++) {
            if (AD_RENDERER_KEYS[i] in wrap) return true;
        }
    }
    return false;
}

export function pruneAdObject(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 14) return;
    if (depth === 0) {
        try { stripEnforcementPayload(obj, 0); } catch {}
    }
    for (let i = 0; i < AD_PRUNE_KEYS.length; i++) {
        if (AD_PRUNE_KEYS[i] in obj) {
            try { delete obj[AD_PRUNE_KEYS[i]]; } catch {}
        }
    }
    try {
        const mr = obj.auxiliaryUi?.messageRenderers;
        if (mr) {
            delete mr.enforcementMessageViewModel;
            delete mr.upsellDialogRenderer;
        }
    } catch {}

    if (Array.isArray(obj.entries) && obj.entries.length) {
        for (let n = obj.entries.length - 1; n >= 0; n--) {
            if (obj.entries[n]?.command?.reelWatchEndpoint?.adClientParams?.isAd === true) {
                try { obj.entries.splice(n, 1); } catch {}
            }
        }
    }
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
        const val = obj[keys[i]];
        if (Array.isArray(val) && val.length) {
            for (let n = val.length - 1; n >= 0; n--) {
                if (isAdItem(val[n])) {
                    try { val.splice(n, 1); } catch {}
                }
            }
        }
    }
    for (let i = 0; i < keys.length; i++) {
        const val = obj[keys[i]];
        if (val && typeof val === 'object') {
            pruneAdObject(val, depth + 1);
        }
    }
}

let _layer0Installed = false;

export function installLayer0AdPrune(win = typeof window !== 'undefined' ? window : null) {
    if (!win || (_layer0Installed && win.__supratubeLayer0Pruned)) return;
    _layer0Installed = true;
    win.__supratubeLayer0Pruned = true;

    const rot = getAntiAdblockRotator(win);
    const nativeParse = typeof win.__supratubeNativeJsonParse === 'function'
        ? win.__supratubeNativeJsonParse
        : (typeof win.JSON?.parse === 'function' ? win.JSON.parse : JSON.parse).bind(win.JSON || JSON);
    const nativeStringify = typeof win.__supratubeNativeJsonStringify === 'function'
        ? win.__supratubeNativeJsonStringify
        : (typeof win.JSON?.stringify === 'function' ? win.JSON.stringify : JSON.stringify).bind(win.JSON || JSON);
    const isActive = () => isAdBlockActive(win, nativeParse);
    let inWrappedParse = false;
    let inWrappedStringify = false;
    const pruneByMode = obj => {
        if (!obj || typeof obj !== 'object' || !isActive()) return;
        pruneAdObject(obj, 0);
    };
    const rewriteOutboundBody = bodyStr => {
        try {
            if (typeof bodyStr !== 'string') return null;
            if (!bodyStr.includes('"contentPlaybackContext"') && !bodyStr.includes('"adSignalsInfo"')) return null;
            if (!isActive() || isRotationExcludedPath(win)) return null;
            const state = rot.state;
            if (!state || state === 'none') {
                if (state === 'none') restoreVisibility(win);
                return null;
            }
            const parsed = nativeParse(bodyStr);
            if (!transformPlayerPayload(parsed, state, { inPlaylist: inPlaylistFromContext(parsed, win) })) {
                return null;
            }
            patchVisibilityVisible(win);
            return nativeStringify(parsed);
        } catch {
            return null;
        }
    };

    try {
        const desc = Object.getOwnPropertyDescriptor(win, 'google_ad_status');
        if (!desc || desc.configurable !== false) {
            Object.defineProperty(win, 'google_ad_status', {
                configurable: true,
                enumerable: true,
                get() { return 1; },
                set() {}
            });
        }
    } catch {
        try { win.google_ad_status = 1; } catch {}
    }

    const trapInitialObj = name => {
        try {
            const desc = Object.getOwnPropertyDescriptor(win, name);
            if (!desc || desc.configurable !== false) {
                let _val = win[name];
                if (_val && typeof _val === 'object') {
                    try { pruneByMode(_val); } catch {}
                }
                Object.defineProperty(win, name, {
                    configurable: true,
                    get() { return _val; },
                    set(v) {
                        try { pruneByMode(v); } catch {}
                        _val = v;
                    }
                });
            } else if (win[name] && typeof win[name] === 'object') {
                try { pruneByMode(win[name]); } catch {}
            }
        } catch {}
    };
    trapInitialObj('ytInitialPlayerResponse');

    try {
        const respProto = win.Response?.prototype;
        if (respProto && typeof respProto.json === 'function' && !respProto.__supratubeJsonTrapped) {
            respProto.__supratubeJsonTrapped = true;
            const origRespJson = respProto.json;
            respProto.json = function () {
                const url = String(this?.url || '');
                const p = origRespJson.apply(this, arguments);
                if (!API_PRUNE_RE.test(url) && !/\/(player|next|watch)\b/.test(url)) return p;
                return p.then(data => {
                    try {
                        if (data && typeof data === 'object') pruneByMode(data);
                    } catch {}
                    return data;
                });
            };
        }
    } catch {}

    // TextEncoder.prototype.encode outbound hook (direct fast wrapper)
    try {
        const teProto = win.TextEncoder?.prototype;
        if (teProto && typeof teProto.encode === 'function' && !teProto.encode.__supratubeTextEncoderTrapped) {
            const origEncode = teProto.encode;
            const wrappedEncode = function (input) {
                if (typeof input === 'string' && input.length >= 40) {
                    try {
                        const nb = rewriteOutboundBody(input);
                        if (nb) return origEncode.call(this, nb);
                    } catch {}
                }
                return origEncode.apply(this, arguments);
            };
            wrappedEncode.__supratubeTextEncoderTrapped = true;
            teProto.encode = wrappedEncode;
        }
    } catch {}

    try {
        const jsonObj = win.JSON;
        if (jsonObj && typeof jsonObj.parse === 'function' && !jsonObj.parse.__supratubeJsonParseTrapped) {
            const origJsonParse = jsonObj.parse;
            const wrappedParse = function (text, reviver) {
                const result = origJsonParse.apply(this, arguments);
                if (inWrappedParse || typeof text !== 'string' || text.length < 40 || !result || typeof result !== 'object') {
                    return result;
                }
                inWrappedParse = true;
                try {
                    const pr = result.playerResponse || result;
                    if (Array.isArray(pr.messages) && pr.messages.length && !isRotationExcludedPath(win)) {
                        pr.messages = pr.messages.filter(m => !(m && (m.youThereRenderer || m.youThereData)));
                    }
                    const ps = pr.playabilityStatus;
                    const hasPlayerShape = Boolean(pr.responseContext || ps);
                    const hasEnforceHint = text.length > 150 && ENFORCE_JSON_FAST_RE.test(text);
                    if ((hasPlayerShape || hasEnforceHint) && isActive()) {
                        if (hasPlayerShape && !isRotationExcludedPath(win) && !win.__supratubeInternalApiDepth) {
                            const vid = pr.videoDetails?.videoId || '';
                            const curUrlVid = (() => {
                                try {
                                    const m = String(win?.location?.search || '').match(/[?&]v=([^&#]+)/);
                                    return m ? decodeURIComponent(m[1]) : '';
                                } catch {
                                    return '';
                                }
                            })();
                            if (!vid || !curUrlVid || vid === curUrlVid) {
                                if (vid) rot.trackVideo(vid);
                                if (ps?.status === 'OK') {
                                    rot.markPlayable(vid);
                                } else if (ps && isRecoverablePlayabilityBlock(ps, origJsonStringifySafe(ps.errorScreen, nativeStringify))) {
                                    const activeVidEl = win?.document?.querySelector?.('#movie_player video, video.html5-main-video');
                                    const healthyPlaying = Boolean(activeVidEl && !activeVidEl.paused && activeVidEl.readyState >= 3 && activeVidEl.currentTime > 0.5);
                                    if (!healthyPlaying) {
                                        rot.advanceState();
                                    }
                                }
                            }
                            const curState = rot.state;
                            if (curState === 'param_first') {
                                const href = String(win?.location?.href || '');
                                if (pr.playerConfig?.audioConfig?.muteOnStart && (href.includes('/watch') || (pr.cards && !ps?.miniplayer))) {
                                    try { delete pr.playerConfig.audioConfig.muteOnStart; } catch {}
                                }
                            } else if (curState === 'ad_type' && pr.playerConfig?.granularVariableSpeedConfig) {
                                pr.playerConfig.granularVariableSpeedConfig.minimumPlaybackRate = 25;
                                pr.playerConfig.granularVariableSpeedConfig.maximumPlaybackRate = 200;
                            }
                        }
                        if (hasEnforceHint) {
                            stripEnforcementPayload(result, 0);
                        }
                    }
                } catch {} finally {
                    inWrappedParse = false;
                }
                return result;
            };
            wrappedParse.__supratubeJsonParseTrapped = true;
            wrappedParse.__supratubeTrapped = true;
            try { Object.defineProperty(jsonObj, 'parse', { value: wrappedParse, configurable: true, writable: true }); }
            catch { jsonObj.parse = wrappedParse; }
        }
        if (jsonObj && typeof jsonObj.stringify === 'function' && !jsonObj.stringify.__supratubeJsonStringifyTrapped) {
            const origJsonStringify = jsonObj.stringify;
            const wrappedStringify = function (value) {
                if (inWrappedStringify) {
                    return origJsonStringify.apply(this, arguments);
                }
                inWrappedStringify = true;
                try {
                    const state = rot.state;
                    if (
                        value &&
                        typeof value === 'object' &&
                        value.context?.client &&
                        !isRotationExcludedPath(win) &&
                        state &&
                        state !== 'none' &&
                        (value.playbackContext || value.playerRequest?.playbackContext) &&
                        isActive()
                    ) {
                        const apc = (value.playerRequest?.playbackContext || value.playbackContext)?.adPlaybackContext;
                        if (!apc || apc.pyv === true || apc.adType === 'AD_TYPE_INSTREAM') {
                            if (transformPlayerPayload(value, state, { inPlaylist: inPlaylistFromContext(value, win) })) {
                                patchVisibilityVisible(win);
                            }
                        }
                    }
                } catch {} finally {
                    inWrappedStringify = false;
                }
                return origJsonStringify.apply(this, arguments);
            };
            wrappedStringify.__supratubeJsonStringifyTrapped = true;
            wrappedStringify.__supratubeTrapped = true;
            try { Object.defineProperty(jsonObj, 'stringify', { value: wrappedStringify, configurable: true, writable: true }); }
            catch { jsonObj.stringify = wrappedStringify; }
        }
    } catch {}

    try {
        if (typeof win.setTimeout === 'function' && !win.setTimeout.__supratubeTimeoutTrap && !win.__supratubeTimeoutTrap) {
            win.__supratubeTimeoutTrap = true;
            const origSetTimeout = win.setTimeout;
            const wrappedTimeout = function (cb, delay) {
                const ctx = this == null ? win : this;
                if (delay === 17000 && typeof cb === 'function') {
                    try {
                        if (Function.prototype.toString.call(cb).includes('[native code]') && isActive()) {
                            const nextArgs = Array.prototype.slice.call(arguments);
                            nextArgs[1] = 17;
                            return origSetTimeout.apply(ctx, nextArgs);
                        }
                    } catch {}
                }
                return origSetTimeout.apply(ctx, arguments);
            };
            wrappedTimeout.__supratubeTimeoutTrap = true;
            win.setTimeout = wrappedTimeout;
        }
    } catch {}

    try {
        const origFetch = win.fetch;
        if (typeof origFetch === 'function') {
            win.fetch = function (input, init) {
                if (init && init.__stInternalProbe === true) {
                    return origFetch.call(this == null ? win : this, input, init);
                }
                let url = '';
                try { url = typeof input === 'string' ? input : (input?.url || ''); } catch {}
                try {
                    if (API_PRUNE_RE.test(url) && init && typeof init.body === 'string') {
                        const nb = rewriteOutboundBody(init.body);
                        if (nb) init = { ...init, body: nb };
                    }
                } catch {}
                const p = origFetch.call(this == null ? win : this, input, init);
                if (!API_PRUNE_RE.test(url)) return p;
                return p.then(resp => {
                    try {
                        if (!resp || !resp.ok) return resp;
                        const ct = resp.headers?.get('content-type') || '';
                        if (!ct.includes('json')) return resp;
                        return resp.clone().text().then(txt => {
                            try {
                                const trimmed = txt.trimStart();
                                if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) {
                                    return resp;
                                }
                                if (API_FAST_SKIP_RE.test(url) && !AD_PAYLOAD_FAST_RE.test(txt)) {
                                    return resp;
                                }
                                const parsed = nativeParse(txt);
                                pruneByMode(parsed);
                                const headers = new Headers(resp.headers);
                                headers.delete('content-length');
                                headers.delete('content-encoding');
                                const outResp = new Response(nativeStringify(parsed), {
                                    status: resp.status,
                                    statusText: resp.statusText,
                                    headers
                                });
                                if (resp.url) {
                                    try { Object.defineProperty(outResp, 'url', { value: resp.url, configurable: true }); } catch {}
                                }
                                return outResp;
                            } catch {
                                return resp;
                            }
                        }).catch(() => resp);
                    } catch {
                        return resp;
                    }
                });
            };
        }
    } catch {}

    try {
        const XHR = win.XMLHttpRequest;
        const proto = XHR?.prototype;
        if (proto && !proto.__supratubePruned) {
            proto.__supratubePruned = true;
            const origOpen = proto.open;
            const origSend = proto.send;
            proto.open = function (method, url) {
                this.__stUrl = String(url || '');
                return origOpen.apply(this, arguments);
            };
            proto.send = function (body) {
                let finalBody = body;
                try {
                    if (!origSend.__supratubeXhrSendTrapped) {
                        const isArr = Array.isArray(body);
                        const raw = isArr ? body[0] : body;
                        if (typeof raw === 'string' && (API_PRUNE_RE.test(this.__stUrl || '') || raw.includes('"contentPlaybackContext"') || raw.includes('"adSignalsInfo"'))) {
                            const nb = rewriteOutboundBody(raw);
                            if (nb) {
                                if (isArr) body[0] = nb;
                                else finalBody = nb;
                            }
                        }
                    }
                } catch {}
                if (API_PRUNE_RE.test(this.__stUrl || '')) {
                    this.addEventListener?.('readystatechange', () => {
                        if (this.readyState !== 4 || this.__stParsedDone) return;
                        try {
                            if (this.responseType === '' || this.responseType === 'text') {
                                const raw = this.responseText;
                                if (raw && raw[0] === '{') {
                                    if (API_FAST_SKIP_RE.test(this.__stUrl || '') && !AD_PAYLOAD_FAST_RE.test(raw)) {
                                        this.__stParsedDone = true;
                                        return;
                                    }
                                    const data = nativeParse(raw);
                                    pruneByMode(data);
                                    const clean = nativeStringify(data);
                                    Object.defineProperty(this, 'responseText', { value: clean, configurable: true });
                                    Object.defineProperty(this, 'response', { value: clean, configurable: true });
                                }
                            } else if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
                                pruneByMode(this.response);
                            }
                        } catch {}
                        this.__stParsedDone = true;
                    });
                }
                return origSend.call(this, finalBody);
            };
            if (!origSend.__supratubeXhrSendTrapped) {
                proto.send.__supratubeXhrSendTrapped = true;
            }
        }
    } catch {}
}

function origJsonStringifySafe(obj, stringifyFn = NATIVE_JSON_STRINGIFY) {
    try {
        const fn = stringifyFn || NATIVE_JSON_STRINGIFY || JSON.stringify;
        return fn(obj || {});
    } catch { return ''; }
}

export function syncAdStylesState(doc = typeof document !== 'undefined' ? document : null, enabled = true) {
    try {
        if (!doc?.documentElement?.dataset) return;
        if (enabled !== false) doc.documentElement.dataset.supratubeAdblock = '1';
        else delete doc.documentElement.dataset.supratubeAdblock;
    } catch {}
}

let _adCssInjected = false;

export function injectAdStyles(doc = typeof document !== 'undefined' ? document : null, enabled = true) {
    syncAdStylesState(doc, enabled);
    if (_adCssInjected || !doc || doc.getElementById?.('supratube-ad-css') || doc.documentElement?.dataset?.supratubeAdCss === '1') return;
    const p = 'html[data-supratube-adblock="1"] ';
    const css = `
        ${p}ytd-action-companion-ad-renderer, ${p}ytd-display-ad-renderer,
        ${p}ytd-video-masthead-ad-v3-renderer, ${p}ytd-overlay-ad-renderer,
        ${p}ytd-promoted-sparkles-web-renderer, ${p}ytd-promoted-video-renderer,
        ${p}ytd-search-pyv-renderer, ${p}ytd-ad-slot-renderer, ${p}yt-about-this-ad-renderer,
        ${p}.ytd-banner-promo-renderer, ${p}#masthead-ad, ${p}ytd-mealbar-promo-renderer,
        ${p}tp-yt-paper-dialog:has(ytd-mealbar-promo-renderer),
        ${p}ytd-in-feed-ad-layout-renderer, ${p}ytd-statement-banner-renderer,
        ${p}ytd-brand-video-singleton-renderer, ${p}#player-ads, ${p}.ytd-ad-slot-renderer,
        ${p}ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
        ${p}ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer),
        ${p}.ytp-ce-element, ${p}.ytp-cards-teaser, ${p}.ytp-ad-overlay-container,
        ${p}.ytp-ad-overlay-slot
        { display: none !important; }

        ${p}.ytp-ad-text-overlay, ${p}.ytp-ad-timed-pie-countdown-container,
        ${p}.ytp-ad-image-overlay
        { visibility: hidden !important; opacity: 0 !important; }

        ${p}ytd-enforcement-message-view-model, ${p}.ytd-enforcement-message-view-model,
        ${p}tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
        ${p}tp-yt-paper-dialog:has(#feedback.ytd-enforcement-message-view-model),
        ${p}yt-dialog-view-model:has(ytd-enforcement-message-view-model),
        ${p}yt-notification-action-renderer:has(a[href*="help.youtube.com/answer/14746816"]),
        ${p}yt-notification-action-renderer:has(a[href*="support.google.com/youtube/answer/3037019"]),
        ${p}tp-yt-paper-toast:has(a[href*="support.google.com/youtube/answer/3037019"]),
        ${p}tp-yt-paper-toast:has(a[href*="help.youtube.com/answer/14746816"])
        { display: none !important; }
    `;
    try {
        if (typeof GM_addStyle === 'function') {
            GM_addStyle(css);
            _adCssInjected = true;
            if (doc.documentElement?.dataset) doc.documentElement.dataset.supratubeAdCss = '1';
            return;
        }
    } catch {}
    const target = doc.head || doc.documentElement;
    if (!target) return;
    const style = doc.createElement('style');
    style.id = 'supratube-ad-css';
    style.textContent = css;
    target.appendChild(style);
    _adCssInjected = true;
    if (doc.documentElement?.dataset) doc.documentElement.dataset.supratubeAdCss = '1';
}

function isAdElementVisible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
    if ('offsetParent' in el && el.offsetParent === null) return false;
    return true;
}

export function isAdPlaying(player) {
    if (!player) return false;
    if (player.classList?.contains('ad-showing') || player.classList?.contains('ad-interrupting')) {
        return true;
    }
    return Boolean(
        isAdElementVisible(player.querySelector?.('.ytp-ad-countdown')) ||
        isAdElementVisible(player.querySelector?.('.ytp-ad-simple-ad-badge')) ||
        isAdElementVisible(player.querySelector?.('.ytp-ad-persistent-progress-bar-container'))
    );
}

export function getSkipBtn(player) {
    if (!player?.querySelector) return null;
    for (let i = 0; i < SKIP_SELECTORS.length; i++) {
        const btn = player.querySelector(SKIP_SELECTORS[i]);
        if (btn && btn.offsetParent !== null) return btn;
    }
    return null;
}

function hasEnforcementLink(el) {
    if (!el?.querySelector) return false;
    return Boolean(
        el.querySelector('a[href*="help.youtube.com/answer/14746816"], a[href*="support.google.com/youtube/answer/3037019"]')
    );
}

function clickSafeDismissButton(container) {
    if (!container?.querySelectorAll) return false;
    const candidates = container.querySelectorAll(
        '#dismiss-button button, #dismiss-button, button[aria-label*="cerrar" i], button[aria-label*="close" i], [id*="dismiss"] button'
    );
    for (let i = 0; i < candidates.length; i++) {
        const btn = candidates[i];
        const txt = String(btn?.textContent || '').trim();
        if (txt && UNSAFE_ENFORCE_BTN_RE.test(txt)) continue;
        try {
            btn.click?.();
            return true;
        } catch {}
    }
    return false;
}

function clickExplicitCloseIcon(container) {
    if (!container?.querySelectorAll) return false;
    const candidates = container.querySelectorAll('button[aria-label], [role="button"][aria-label]');
    for (let i = 0; i < candidates.length; i++) {
        const btn = candidates[i];
        const label = String(btn?.getAttribute?.('aria-label') || '');
        const txt = String(btn?.textContent || '').trim();
        if (!SAFE_CLOSE_LABEL_RE.test(label)) continue;
        if (txt && UNSAFE_ENFORCE_BTN_RE.test(txt)) continue;
        try {
            btn.click?.();
            return true;
        } catch {}
    }
    return false;
}

function removeDialogContainer(node) {
    const wrap = node?.closest?.('tp-yt-paper-dialog, yt-dialog-view-model, yt-dialog-container, [role="dialog"]');
    const target = (wrap && String(wrap.tagName || '').toUpperCase() !== 'YTD-POPUP-CONTAINER') ? wrap : node;
    try { target?.remove?.(); } catch {}
}

export function dismissEnforcement(
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    { player = null, video = null, videoId = '' } = {}
) {
    // Step A: runtime config suppression
    try {
        const popups = win?.yt?.config_?.openPopupConfig?.supportedPopups;
        if (popups && typeof popups === 'object') {
            const keys = Object.keys(popups);
            for (let i = 0; i < keys.length; i++) {
                const k = keys[i];
                if (SUPPORTED_POPUP_KILL_RE.test(k)) popups[k] = false;
            }
        }
    } catch {}
    try {
        const d = win?.ytcfg?.data_?.PLAYER_VARS;
        if (d) d.ad3_module = '0';
    } catch {}
    try {
        const flags = win?.ytcfg?.data_?.EXPERIMENT_FLAGS;
        if (flags && typeof flags === 'object') {
            if ('web_enable_ad_enforcement' in flags) flags.web_enable_ad_enforcement = false;
            if ('kevlar_adblock_enforcement' in flags) flags.kevlar_adblock_enforcement = false;
        }
    } catch {}

    let killedPopup = false;
    let killedPlayerBlock = false;
    const activePlayer = player || doc?.getElementById?.('movie_player') || doc?.querySelector?.('#movie_player');

    // Step B: surgical DOM removal (never click "Permitir anuncios" or "Actualizar página")
    if (doc) {
        for (let i = 0; i < ENFORCEMENT_SELS.length; i++) {
            const sel = ENFORCEMENT_SELS[i];
            const nodes = doc.querySelectorAll?.(sel) || (() => {
                const single = doc.querySelector?.(sel);
                return single ? [single] : [];
            })();
            const isPlayerErrSel = PLAYER_ERR_SELS.has(sel);
            for (let n = 0; n < nodes.length; n++) {
                const modal = nodes[n];
                if (!modal) continue;
                if (isPlayerErrSel) {
                    const hasEnforceChild = Boolean(modal.querySelector?.('ytd-enforcement-message-view-model, .ytd-enforcement-message-view-model'));
                    if (!hasEnforceChild && !isAntiAdblockText(modal.textContent)) continue;
                    killedPlayerBlock = true;
                } else {
                    killedPopup = true;
                    if (activePlayer?.contains?.(modal) || modal.closest?.('#movie_player')) {
                        killedPlayerBlock = true;
                    }
                }
                clickSafeDismissButton(modal);
                removeDialogContainer(modal);
            }
        }

        const dialogs = doc.querySelectorAll?.('tp-yt-paper-dialog, yt-dialog-view-model, yt-dialog-container, [role="dialog"], [aria-modal="true"]') || [];
        for (let i = 0; i < dialogs.length; i++) {
            const dlg = dialogs[i];
            if (!dlg || dlg.style?.display === 'none') continue;
            if (String(dlg.tagName || '').toUpperCase() === 'YTD-POPUP-CONTAINER') continue;
            if (
                String(dlg.tagName || '').toUpperCase() === 'YT-CONFIRM-DIALOG-RENDERER' ||
                dlg.querySelector?.('yt-confirm-dialog-renderer') ||
                YOU_THERE_TEXT_RE.test(String(dlg.textContent || ''))
            ) {
                continue;
            }
            const matches = Boolean(
                dlg.querySelector?.('ytd-enforcement-message-view-model, .ytd-enforcement-message-view-model') ||
                hasEnforcementLink(dlg) ||
                isAntiAdblockText(dlg.textContent)
            );
            if (!matches) continue;
            clickExplicitCloseIcon(dlg);
            removeDialogContainer(dlg);
            killedPopup = true;
        }

        const toasts = doc.querySelectorAll?.('yt-notification-action-renderer, tp-yt-paper-toast') || [];
        for (let i = 0; i < toasts.length; i++) {
            const toast = toasts[i];
            if (!toast) continue;
            if (hasEnforcementLink(toast) || isAntiAdblockText(toast.textContent)) {
                const target = toast.closest?.('tp-yt-paper-toast') || toast;
                try { target.remove?.(); } catch {}
                killedPopup = true;
            }
        }
    }

    // Step C: backdrop cleanup + scroll unlock + auto-resume video
    const activeVideo = video || activePlayer?.querySelector?.('video') || doc?.querySelector?.('video.html5-main-video, video');
    if (doc && (killedPopup || killedPlayerBlock)) {
        const backdrops = doc.querySelectorAll?.('tp-yt-iron-overlay-backdrop') || (() => {
            const one = doc.querySelector?.('tp-yt-iron-overlay-backdrop');
            return one ? [one] : [];
        })();
        for (let i = 0; i < backdrops.length; i++) {
            try { backdrops[i].removeAttribute?.('opened'); } catch {}
            try { backdrops[i].remove?.(); } catch {}
        }
        try {
            if (doc.documentElement?.style) {
                doc.documentElement.style.overflow = '';
                doc.documentElement.style.overflowY = '';
            }
        } catch {}
        try {
            if (doc.body?.style) {
                doc.body.style.overflow = '';
                doc.body.style.overflowY = '';
            }
        } catch {}
        if (activeVideo && activeVideo.paused && !activeVideo.ended) {
            try { activeVideo.play?.()?.catch?.(() => {}); } catch {}
            const schedule = typeof win?.setTimeout === 'function' ? win.setTimeout.bind(win) : (typeof setTimeout === 'function' ? setTimeout : null);
            if (schedule) {
                schedule(() => {
                    try {
                        if (activeVideo.paused && !activeVideo.ended) {
                            activeVideo.play?.()?.catch?.(() => {});
                        }
                    } catch {}
                }, 220);
            }
        }
    }

    // Step D: 2026 native player recovery (AdGuard + uBlock rotation)
    let needsPlayerRecovery = killedPlayerBlock;
    let errScreenEl = null;
    let watchUnavailableEl = null;
    const rot = getAntiAdblockRotator(win);
    try {
        const pr = activePlayer?.getPlayerResponse?.();
        const ps = pr?.playabilityStatus;
        if (!needsPlayerRecovery && ps && isRecoverablePlayabilityBlock(ps, origJsonStringifySafe(ps.errorScreen))) {
            needsPlayerRecovery = true;
        }
        if (doc) {
            errScreenEl = doc.querySelector?.('yt-playability-error-supported-renderers#error-screen, #movie_player > .ytp-error') || null;
            watchUnavailableEl = doc.querySelector?.('ytd-watch-flexy[player-unavailable]') || null;
            const realUnavailable = Boolean(doc.querySelector?.('yt-playability-error-supported-renderers#error-screen a[href*="answer/2802245"]'));
            if (!needsPlayerRecovery && !realUnavailable && !EXCLUDED_PLAYABILITY_STATUSES.has(String(ps?.status || '')) && !ps?.errorScreen?.playerCaptchaViewModel) {
                if (errScreenEl || watchUnavailableEl) {
                    const txt = String(errScreenEl?.textContent || watchUnavailableEl?.textContent || '');
                    const vd = activePlayer?.getVideoData?.();
                    if (SOFT_BLOCK_ERROR_RE.test(txt) || isAntiAdblockText(txt) || (vd && vd.errorCode != null)) {
                        needsPlayerRecovery = true;
                    }
                }
            }
        }
        if (!needsPlayerRecovery && activePlayer?.getStatsForNerds && activePlayer?.getPlayerStateObject) {
            const stObj = activePlayer.getPlayerStateObject();
            const stats = activePlayer.getStatsForNerds();
            const stallNow = Date.now();
            const curStallVid = String(videoId || activePlayer.getVideoData?.()?.video_id || '').trim();
            const isZeroBufStall = Boolean(
                stObj?.isBuffering &&
                stats?.buffer_health_seconds === '0.00 s' &&
                stats?.resolution === '0x0' &&
                (!activeVideo || (Number(activeVideo.readyState) || 0) < 2)
            );
            if (isZeroBufStall && curStallVid) {
                if (rot.zeroBufVid !== curStallVid || !rot.zeroBufSince) {
                    rot.zeroBufVid = curStallVid;
                    rot.zeroBufSince = stallNow;
                } else if (stallNow - rot.zeroBufSince >= 4500) {
                    needsPlayerRecovery = true;
                }
            } else {
                rot.zeroBufVid = '';
                rot.zeroBufSince = 0;
            }
        }
        if (!needsPlayerRecovery && rot.stallDetected) {
            needsPlayerRecovery = true;
        }
    } catch {}

    const reloadActivePlayer = (vid, startSec) => {
        let listId = '';
        try {
            const search = String(win?.location?.search || '');
            const m = search.match(/[?&]list=([^&#]+)/);
            if (m) listId = decodeURIComponent(m[1]);
        } catch {}
        try {
            if (listId) {
                activePlayer.loadVideoById({ videoId: vid, startSeconds: startSec, list: listId, listType: 'playlist' });
            } else {
                activePlayer.loadVideoById(vid, startSec);
            }
        } catch {
            try { activePlayer.loadVideoById(vid, startSec); } catch {}
        }
    };

    if (needsPlayerRecovery && activePlayer && win) {
        if (doc) {
            const confirmDialogs = doc.querySelectorAll?.('yt-confirm-dialog-renderer, tp-yt-paper-dialog[opened]:not([hidden])') || [];
            for (let i = 0; i < confirmDialogs.length; i++) {
                const cd = confirmDialogs[i];
                if (!cd || cd.hidden || cd.style?.display === 'none' || cd.closest?.('[hidden]')) continue;
                if (
                    String(cd.tagName || '').toUpperCase() === 'YT-CONFIRM-DIALOG-RENDERER' ||
                    YOU_THERE_TEXT_RE.test(String(cd.textContent || ''))
                ) {
                    return Boolean(killedPopup || killedPlayerBlock);
                }
            }
        }
        if (errScreenEl?.style) {
            try { errScreenEl.style.display = 'none'; } catch {}
        }
        if (watchUnavailableEl?.removeAttribute) {
            try { watchUnavailableEl.removeAttribute('player-unavailable'); } catch {}
        }
        const vid = String(videoId || activePlayer.getVideoData?.()?.video_id || '').trim();
        const urlVid = (() => {
            try {
                const m = String(win?.location?.search || '').match(/[?&]v=([^&#]+)/);
                return m ? decodeURIComponent(m[1]) : '';
            } catch {
                return '';
            }
        })();
        if (vid && urlVid && vid !== urlVid) {
            return Boolean(killedPopup || killedPlayerBlock);
        }
        if (vid) {
            rot.trackVideo(vid);
            const now = Date.now();
            const startSec = Math.max(0, Math.floor(Number(activeVideo?.currentTime) || 0));
            if (rot.state === 'none') {
                rot.restoreVisibility?.();
                if (rot.finalReloadedVids?.has(vid)) {
                    return Boolean(killedPopup || killedPlayerBlock);
                }
                if (typeof activePlayer.loadVideoById === 'function') {
                    rot.finalReloadedVids?.add(vid);
                    rot.lastReloadAt = now;
                    rot.stallDetected = false;
                    rot.zeroBufSince = 0;
                    rot.zeroBufVid = '';
                    reloadActivePlayer(vid, startSec);
                    return true;
                }
                return Boolean(killedPopup || killedPlayerBlock);
            }
            if (
                typeof activePlayer.loadVideoById === 'function' &&
                (rot.lastReloadAt === 0 || now - rot.lastReloadAt >= FINAL_RELOAD_COOLDOWN_MS)
            ) {
                if (rot.reloadCountForVid > 0) {
                    rot.advanceState(now);
                }
                if (rot.state === 'none') {
                    rot.restoreVisibility?.();
                    if (rot.finalReloadedVids?.has(vid)) {
                        return Boolean(killedPopup || killedPlayerBlock);
                    }
                    rot.finalReloadedVids?.add(vid);
                }
                rot.reloadCountForVid++;
                rot.lastReloadAt = now;
                rot.stallDetected = false;
                rot.zeroBufSince = 0;
                rot.zeroBufVid = '';
                reloadActivePlayer(vid, startSec);
            }
            return true;
        }
    }

    return Boolean(killedPopup || killedPlayerBlock);
}

export function trySkipAd({ enabled, player, video, state, doc, win, videoId = '' }) {
    if (!enabled) return false;
    const btn = getSkipBtn(player);
    if (btn) {
        if (video && isFinite(video.duration) && video.duration > 0) {
            try { video.currentTime = video.duration - 0.1; } catch {}
        }
        try {
            if (typeof MouseEvent === 'function' && win) {
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: win }));
            }
            btn.click();
        } catch {}
        if (video) {
            video.playbackRate = 1;
            video.muted = false;
            if (state.adSpeedActive) video.volume = state.prevVolume;
        }
        state.adSpeedActive = false;
        return true;
    }

    const adActive = isAdPlaying(player);
    if (video && adActive && !state.adSpeedActive) {
        state.adSpeedActive = true;
        state.prevVolume = typeof video.volume === 'number' ? video.volume : 1;
        video.playbackRate = 16;
        video.muted = true;
    } else if (video && !adActive && state.adSpeedActive) {
        video.playbackRate = 1;
        video.muted = false;
        video.volume = state.prevVolume;
        state.adSpeedActive = false;
    }

    if (player?.querySelectorAll) {
        player.querySelectorAll('.ytp-ad-overlay-close-button, .ytp-ad-overlay-slot-close-button').forEach(b => {
            try { b.click(); } catch {}
        });
    }
    dismissEnforcement(doc, win, { player, video, videoId });
    return adActive;
}
