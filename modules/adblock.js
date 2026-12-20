import { AD_PRUNE_KEYS, AD_RENDERER_KEYS, SKIP_SELECTORS, ENFORCEMENT_SELS, ENFORCEMENT_OBJ_KEYS } from './config.js';

const API_PRUNE_RE = /\/youtubei\/v1\/(player|next|get_watch|reel\/reel_item_watch|browse|search|guide)/;
const ANTI_ADBLOCK_TEXT_RE = /bloqueador(?:es)?\s+de\s+anuncios|infringen\s+las\s+condiciones|cu[aá]l\s+de\s+estas\s+extensiones\s+tiene|no\s+ejecutar\s+en\s+p[aá]ginas\s+de\s+este\s+sitio|permitir\s+anuncios\s+de\s+youtube|reproductor\s+de\s+video\s+se\s+bloquear[aá]|ad\s*blocker|which\s+of\s+these\s+extensions\s+do\s+you\s+have|allow\s+youtube\s+ads|violates?\s+youtube'?s\s+terms|video\s+player\s+will\s+be\s+blocked|experiencing\s+interruptions|ublock\s+origin[\s\S]{0,80}adblock|adblock\s+plus[\s\S]{0,80}ublock|блокировщик|广告拦截|help\.youtube\.com\/answer\/14746816|support\.google\.com\/youtube\/answer\/3037019|hubo\s+un\s+problema[\s\S]{0,40}vuelve\s+a\s+intentarlo|something\s+went\s+wrong[\s\S]{0,40}try\s+again\s+later|answer\/3037019/i;
const SOFT_BLOCK_ERROR_RE = /hubo\s+un\s+problema[\s\S]{0,40}vuelve\s+a\s+intentarlo|something\s+went\s+wrong[\s\S]{0,40}try\s+again\s+later|answer\/3037019/i;
const EXCLUDED_PLAYABILITY_STATUSES = new Set([
    'LOGIN_REQUIRED',
    'CONTENT_CHECK_REQUIRED',
    'AGE_CHECK_REQUIRED',
    'AGE_VERIFICATION_REQUIRED'
]);
const ROT_STATES = Object.freeze(['idle', 'eafg', 'oaeb', 'channel', 'param_second', 'pyv', 'ad_type', 'embed_fallback']);
const ROT_PARAMS = new Set(['eAFgAQ', 'oAEBogYBLg', '8AUB']);
const EMBED_FALLBACK_ID = 'supratube-embed-fallback';

export function getAntiAdblockRotator(win = typeof window !== 'undefined' ? window : null) {
    if (!win) {
        return {
            state: 'idle',
            stickyState: '',
            lastVideoId: '',
            lastAdvanceAt: 0,
            lastReloadAt: 0,
            reloadCountForVid: 0,
            trackVideo() {},
            advanceState() { return 'idle'; },
            markPlayable() {}
        };
    }
    if (!win.__supratubeAntiAdblockRot) {
        const rot = {
            state: 'idle',
            stickyState: '',
            lastVideoId: '',
            lastAdvanceAt: 0,
            lastReloadAt: 0,
            reloadCountForVid: 0,
            trackVideo(vid) {
                const clean = String(vid || '').trim();
                if (!clean || clean === rot.lastVideoId) return;
                rot.lastVideoId = clean;
                rot.reloadCountForVid = 0;
                rot.lastAdvanceAt = 0;
                rot.lastReloadAt = 0;
                rot.state = rot.stickyState || 'idle';
            },
            advanceState(now = Date.now()) {
                if (rot.state === 'embed_fallback') return rot.state;
                if (now - rot.lastAdvanceAt < 1400) return rot.state;
                rot.lastAdvanceAt = now;
                const idx = ROT_STATES.indexOf(rot.state);
                const nextIdx = idx < 0 ? 1 : Math.min(ROT_STATES.length - 1, idx + 1);
                rot.state = ROT_STATES[nextIdx];
                return rot.state;
            },
            markPlayable(vid = '') {
                if (vid && rot.lastVideoId && vid !== rot.lastVideoId) return;
                if (rot.state && rot.state !== 'idle' && rot.state !== 'embed_fallback') {
                    rot.stickyState = rot.state;
                }
            }
        };
        win.__supratubeAntiAdblockRot = rot;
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
    if (!state || state === 'idle' || state === 'embed_fallback') return false;
    const nested = Boolean(msg.playerRequest && typeof msg.playerRequest === 'object');
    const pc = nested ? msg.playerRequest.playbackContext : msg.playbackContext;
    if (!pc || typeof pc !== 'object') return false;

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

    const cpc = pc.contentPlaybackContext;
    if (state === 'eafg') {
        putParams('eAFgAQ');
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'oaeb') {
        putParams('oAEBogYBLg');
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'channel') {
        if (!inPlaylist && msg.context.client.clientName === 'WEB') {
            msg.context.client.clientScreen = 'CHANNEL';
        }
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'param_second') {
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

function isAdSkipActive(win) {
    try {
        const raw = win?.document?.documentElement?.dataset?.supratubeSettings;
        if (!raw) return true;
        const parsed = JSON.parse(raw);
        return parsed?.adSkip !== false;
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

export function clearAntiAdblockFallback(doc = typeof document !== 'undefined' ? document : null) {
    try {
        const el = doc?.getElementById?.(EMBED_FALLBACK_ID);
        el?.remove?.();
    } catch {}
}

function mountEmbedFallback(player, doc, win, vid, startSec = 0) {
    if (!player || !doc || !vid) return false;
    if (doc.getElementById?.(EMBED_FALLBACK_ID)) return true;
    try {
        if (player.style && (!player.style.position || player.style.position === 'static')) {
            player.style.position = 'relative';
        }
        const wrap = doc.createElement('div');
        wrap.id = EMBED_FALLBACK_ID;
        if (wrap.style) {
            Object.assign(wrap.style, {
                position: 'absolute',
                inset: '0',
                zIndex: '250',
                background: '#000'
            });
        }
        const iframe = doc.createElement('iframe');
        const safeStart = Math.max(0, Math.floor(Number(startSec) || 0));
        iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&start=${safeStart}&rel=0`;
        iframe.setAttribute?.('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
        iframe.setAttribute?.('allowfullscreen', 'true');
        if (iframe.style) {
            Object.assign(iframe.style, {
                width: '100%',
                height: '100%',
                border: '0',
                display: 'block'
            });
        }
        const retryBtn = doc.createElement('button');
        retryBtn.type = 'button';
        retryBtn.textContent = 'Reintentar YouTube';
        if (retryBtn.style) {
            Object.assign(retryBtn.style, {
                position: 'absolute',
                top: '12px',
                right: '12px',
                zIndex: '251',
                padding: '6px 12px',
                borderRadius: '16px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(15,15,15,0.82)',
                color: '#fff',
                fontSize: '12px',
                cursor: 'pointer'
            });
        }
        retryBtn.addEventListener?.('click', () => {
            clearAntiAdblockFallback(doc);
            const rot = getAntiAdblockRotator(win);
            rot.state = 'eafg';
            rot.lastReloadAt = 0;
            rot.reloadCountForVid = 0;
            try { player.loadVideoById?.(vid, safeStart); } catch {}
        });
        wrap.appendChild?.(iframe);
        wrap.appendChild?.(retryBtn);
        player.appendChild?.(wrap);
        return true;
    } catch {
        return false;
    }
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

function isEnforcementAction(action) {
    if (!action || typeof action !== 'object') return false;
    const popup = action.openPopupAction?.popup || action.showDialogCommand?.dialog || action.modalWithTitleAndButtonRenderer;
    if (!popup || typeof popup !== 'object') return false;
    for (let i = 0; i < ENFORCEMENT_OBJ_KEYS.length; i++) {
        if (ENFORCEMENT_OBJ_KEYS[i] in popup) return true;
    }
    if (popup.confirmDialogRenderer || popup.dialogViewModel || popup.enforcementMessageViewModel) {
        try {
            const s = JSON.stringify(popup).slice(0, 2500);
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

export function injectNoAdContextBody(body) {
    try {
        if (typeof body !== 'string') return null;
        if (body.indexOf('"contentPlaybackContext"') === -1) return null;
        if (body.indexOf('isInlinePlaybackNoAd') !== -1) return null;
        return body.replace(
            /"contentPlaybackContext"\s*:\s*\{/,
            '"contentPlaybackContext":{"isInlinePlaybackNoAd":true,'
        );
    } catch {
        return null;
    }
}

let _layer0Installed = false;

export function installLayer0AdPrune(win = typeof window !== 'undefined' ? window : null) {
    if (!win || (_layer0Installed && win.__supratubeLayer0Pruned)) return;
    _layer0Installed = true;
    win.__supratubeLayer0Pruned = true;

    const rot = getAntiAdblockRotator(win);
    const pruneByMode = obj => {
        if (!obj || typeof obj !== 'object') return;
        if (isAdSkipActive(win)) pruneAdObject(obj, 0);
        else stripEnforcementPayload(obj, 0);
    };
    const rewriteOutboundBody = bodyStr => {
        try {
            if (typeof bodyStr !== 'string' || !bodyStr.includes('"contentPlaybackContext"')) return null;
            if (isRotationExcludedPath(win)) return null;
            if (rot.state === 'idle' || rot.state === 'embed_fallback') return null;
            const parsed = JSON.parse(bodyStr);
            if (!transformPlayerPayload(parsed, rot.state, { inPlaylist: inPlaylistFromContext(parsed, win) })) {
                return null;
            }
            return JSON.stringify(parsed);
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
    trapInitialObj('ytInitialData');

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

    try {
        const jsonObj = win.JSON;
        if (jsonObj && typeof jsonObj.parse === 'function' && !jsonObj.parse.__supratubeTrapped) {
            const origJsonParse = jsonObj.parse;
            const wrappedParse = function (text, reviver) {
                const result = origJsonParse.apply(this, arguments);
                try {
                    if (result && typeof result === 'object') {
                        const ps = result.playabilityStatus || result.playerResponse?.playabilityStatus;
                        if (ps && typeof ps === 'object') {
                            const vid = result.videoDetails?.videoId || result.playerResponse?.videoDetails?.videoId || '';
                            if (vid) rot.trackVideo(vid);
                            if (ps.status === 'OK') {
                                rot.markPlayable(vid);
                            } else if (isRecoverablePlayabilityBlock(ps, origJsonStringifySafe(ps.errorScreen))) {
                                rot.advanceState();
                            }
                        }
                        if (typeof text === 'string' && text.length > 150 && ENFORCE_JSON_FAST_RE.test(text)) {
                            stripEnforcementPayload(result, 0);
                        }
                    }
                } catch {}
                return result;
            };
            wrappedParse.__supratubeTrapped = true;
            try { Object.defineProperty(jsonObj, 'parse', { value: wrappedParse, configurable: true, writable: true }); }
            catch { jsonObj.parse = wrappedParse; }
        }
        if (jsonObj && typeof jsonObj.stringify === 'function' && !jsonObj.stringify.__supratubeTrapped) {
            const origJsonStringify = jsonObj.stringify;
            const wrappedStringify = function (value) {
                try {
                    if (
                        value &&
                        typeof value === 'object' &&
                        value.context?.client &&
                        !isRotationExcludedPath(win) &&
                        rot.state !== 'idle' &&
                        rot.state !== 'embed_fallback' &&
                        (value.playbackContext || value.playerRequest?.playbackContext)
                    ) {
                        transformPlayerPayload(value, rot.state, { inPlaylist: inPlaylistFromContext(value, win) });
                    }
                } catch {}
                return origJsonStringify.apply(this, arguments);
            };
            wrappedStringify.__supratubeTrapped = true;
            try { Object.defineProperty(jsonObj, 'stringify', { value: wrappedStringify, configurable: true, writable: true }); }
            catch { jsonObj.stringify = wrappedStringify; }
        }
    } catch {}

    try {
        if (win.Promise?.prototype?.then && !win.__supratubeAbnTrap && typeof Proxy === 'function') {
            win.__supratubeAbnTrap = true;
            win.Promise.prototype.then = new Proxy(win.Promise.prototype.then, {
                apply(target, thisArg, args) {
                    try {
                        const fn = args?.[0];
                        if (typeof fn === 'function' && Function.prototype.toString.call(fn).includes('onAbnormalityDetected')) {
                            args[0] = function () {};
                        }
                    } catch {}
                    return Reflect.apply(target, thisArg, args);
                }
            });
        }
    } catch {}

    try {
        if (typeof win.setTimeout === 'function' && !win.__supratubeTimeoutTrap) {
            win.__supratubeTimeoutTrap = true;
            const origSetTimeout = win.setTimeout;
            win.setTimeout = function (cb, delay) {
                try {
                    if (
                        delay === 17000 &&
                        typeof cb === 'function' &&
                        Function.prototype.toString.call(cb).includes('[native code]')
                    ) {
                        const nextArgs = Array.prototype.slice.call(arguments);
                        nextArgs[1] = 17;
                        return origSetTimeout.apply(this, nextArgs);
                    }
                } catch {}
                return origSetTimeout.apply(this, arguments);
            };
        }
    } catch {}

    try {
        const nodeProto = win.Node?.prototype;
        if (nodeProto && typeof nodeProto.appendChild === 'function' && !nodeProto.__supratubeIframeGuard && typeof Proxy === 'function') {
            nodeProto.__supratubeIframeGuard = true;
            nodeProto.appendChild = new Proxy(nodeProto.appendChild, {
                apply(target, thisArg, args) {
                    const out = Reflect.apply(target, thisArg, args);
                    try {
                        if (
                            out &&
                            String(out.tagName || '').toUpperCase() === 'IFRAME' &&
                            out.src === 'about:blank' &&
                            out.contentWindow
                        ) {
                            if (typeof win.fetch === 'function') out.contentWindow.fetch = win.fetch;
                            if (win.Request) out.contentWindow.Request = win.Request;
                        }
                    } catch {}
                    return out;
                }
            });
        }
    } catch {}

    try {
        const origFetch = win.fetch;
        if (typeof origFetch === 'function') {
            win.fetch = function (input, init) {
                let url = '';
                try { url = typeof input === 'string' ? input : (input?.url || ''); } catch {}
                try {
                    if (API_PRUNE_RE.test(url) && init && typeof init.body === 'string') {
                        const nb = rewriteOutboundBody(init.body);
                        if (nb) init = { ...init, body: nb };
                    }
                } catch {}
                const p = origFetch.call(this, input, init);
                if (!API_PRUNE_RE.test(url)) return p;
                return p.then(resp => {
                    try {
                        if (!resp || !resp.ok) return resp;
                        const ct = resp.headers?.get('content-type') || '';
                        if (!ct.includes('json')) return resp;
                        return resp.clone().text().then(txt => {
                            try {
                                const parsed = JSON.parse(txt);
                                pruneByMode(parsed);
                                const headers = new Headers(resp.headers);
                                headers.delete('content-length');
                                return new Response(JSON.stringify(parsed), {
                                    status: resp.status,
                                    statusText: resp.statusText,
                                    headers
                                });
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
                    if (API_PRUNE_RE.test(this.__stUrl || '') && typeof body === 'string') {
                        const nb = rewriteOutboundBody(body);
                        if (nb) finalBody = nb;
                    }
                } catch {}
                if (API_PRUNE_RE.test(this.__stUrl || '')) {
                    this.addEventListener('readystatechange', () => {
                        if (this.readyState !== 4 || this.__stParsedDone) return;
                        try {
                            if (this.responseType === '' || this.responseType === 'text') {
                                const raw = this.responseText;
                                if (raw && raw[0] === '{') {
                                    const data = JSON.parse(raw);
                                    pruneByMode(data);
                                    const clean = JSON.stringify(data);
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
        }
    } catch {}
}

function origJsonStringifySafe(obj) {
    try { return JSON.stringify(obj || {}); } catch { return ''; }
}

let _adCssInjected = false;

export function injectAdStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (_adCssInjected || !doc || doc.getElementById?.('supratube-ad-css') || doc.documentElement?.dataset?.supratubeAdCss === '1') return;
    const css = `
        ytd-action-companion-ad-renderer, ytd-display-ad-renderer,
        ytd-video-masthead-ad-v3-renderer, ytd-overlay-ad-renderer,
        ytd-promoted-sparkles-web-renderer, ytd-promoted-video-renderer,
        ytd-search-pyv-renderer, ytd-ad-slot-renderer, yt-about-this-ad-renderer,
        .ytd-banner-promo-renderer, #masthead-ad, ytd-mealbar-promo-renderer,
        tp-yt-paper-dialog:has(ytd-mealbar-promo-renderer),
        ytd-in-feed-ad-layout-renderer, ytd-statement-banner-renderer,
        ytd-brand-video-singleton-renderer, #player-ads, .ytd-ad-slot-renderer,
        ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
        ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer),
        .ytp-ce-element, .ytp-cards-teaser, .ytp-ad-overlay-container,
        .ytp-ad-overlay-slot
        { display: none !important; }

        .ytp-ad-text-overlay, .ytp-ad-timed-pie-countdown-container,
        .ytp-ad-image-overlay
        { visibility: hidden !important; opacity: 0 !important; }

        ytd-enforcement-message-view-model, .ytd-enforcement-message-view-model,
        tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
        tp-yt-paper-dialog:has(#feedback.ytd-enforcement-message-view-model),
        yt-dialog-view-model:has(ytd-enforcement-message-view-model),
        yt-notification-action-renderer:has(a[href*="help.youtube.com/answer/14746816"]),
        yt-notification-action-renderer:has(a[href*="support.google.com/youtube/answer/3037019"])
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

export function isAdPlaying(player) {
    if (!player) return false;
    if (player.classList?.contains('ad-showing') || player.classList?.contains('ad-interrupting')) {
        return true;
    }
    return Boolean(
        player.querySelector?.('.ytp-ad-countdown') ||
        player.querySelector?.('.ytp-ad-simple-ad-badge') ||
        player.querySelector?.('.ytp-ad-persistent-progress-bar-container')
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

        const toasts = doc.querySelectorAll?.('yt-notification-action-renderer') || [];
        for (let i = 0; i < toasts.length; i++) {
            const toast = toasts[i];
            if (!toast) continue;
            if (hasEnforcementLink(toast) || isAntiAdblockText(toast.textContent)) {
                try { toast.remove?.(); } catch {}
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
            const schedule = win?.setTimeout || (typeof setTimeout === 'function' ? setTimeout : null);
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

    // Step D: 2026 player 3037019 / error screen / stall rotation + embed fallback recovery
    let needsPlayerRecovery = killedPlayerBlock;
    let errScreenEl = null;
    let watchUnavailableEl = null;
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
            if (stObj?.isBuffering && stats?.buffer_health_seconds === '0.00 s' && stats?.resolution === '0x0') {
                needsPlayerRecovery = true;
            }
        }
    } catch {}

    if (needsPlayerRecovery && activePlayer && win) {
        if (errScreenEl?.style) {
            try { errScreenEl.style.display = 'none'; } catch {}
        }
        if (watchUnavailableEl?.removeAttribute) {
            try { watchUnavailableEl.removeAttribute('player-unavailable'); } catch {}
        }
        const vid = String(videoId || activePlayer.getVideoData?.()?.video_id || '').trim();
        if (vid) {
            const rot = getAntiAdblockRotator(win);
            rot.trackVideo(vid);
            const now = Date.now();
            const startSec = Math.max(0, Math.floor(Number(activeVideo?.currentTime) || 0));
            const shouldAdvance = rot.state === 'idle' || (now - rot.lastReloadAt >= 1800);
            if (shouldAdvance) rot.advanceState(now);
            if (rot.state === 'embed_fallback') {
                mountEmbedFallback(activePlayer, doc, win, vid, startSec);
                return true;
            }
            if (
                typeof activePlayer.loadVideoById === 'function' &&
                rot.reloadCountForVid < 7 &&
                (rot.lastReloadAt === 0 || now - rot.lastReloadAt >= 1800)
            ) {
                rot.reloadCountForVid++;
                rot.lastReloadAt = now;
                try {
                    activePlayer.loadVideoById(vid, startSec);
                } catch {}
            }
            return true;
        }
    }

    return Boolean(killedPopup || killedPlayerBlock);
}

export function trySkipAd({ enabled, player, video, state, doc, win }) {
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
    dismissEnforcement(doc, win, { player, video });
    return adActive;
}
