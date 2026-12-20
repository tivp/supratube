import { AD_PRUNE_KEYS, AD_RENDERER_KEYS, SKIP_SELECTORS, ENFORCEMENT_SELS, ENFORCEMENT_OBJ_KEYS } from './config.js';

const API_PRUNE_RE = /\/youtubei\/v1\/(player|next|get_watch|reel\/reel_item_watch|browse|search|guide)/;
const ANTI_ADBLOCK_TEXT_RE = /bloqueador(?:es)?\s+de\s+anuncios|infringen\s+las\s+condiciones|cu[aá]l\s+de\s+estas\s+extensiones\s+tiene|no\s+ejecutar\s+en\s+p[aá]ginas\s+de\s+este\s+sitio|permitir\s+anuncios\s+de\s+youtube|reproductor\s+de\s+video\s+se\s+bloquear[aá]|ad\s*blocker|which\s+of\s+these\s+extensions\s+do\s+you\s+have|allow\s+youtube\s+ads|violates?\s+youtube'?s\s+terms|video\s+player\s+will\s+be\s+blocked|experiencing\s+interruptions|ublock\s+origin[\s\S]{0,80}adblock|adblock\s+plus[\s\S]{0,80}ublock|блокировщик|广告拦截|help\.youtube\.com\/answer\/14746816|support\.google\.com\/youtube\/answer\/3037019/i;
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
    if (!win || _layer0Installed || win.__supratubeLayer0Pruned) return;
    _layer0Installed = true;
    win.__supratubeLayer0Pruned = true;

    const trapInitialObj = name => {
        try {
            const desc = Object.getOwnPropertyDescriptor(win, name);
            if (!desc || desc.configurable !== false) {
                let _val = win[name];
                if (_val && typeof _val === 'object') {
                    try { pruneAdObject(_val, 0); } catch {}
                }
                Object.defineProperty(win, name, {
                    configurable: true,
                    get() { return _val; },
                    set(v) {
                        try { pruneAdObject(v, 0); } catch {}
                        _val = v;
                    }
                });
            } else if (win[name] && typeof win[name] === 'object') {
                try { pruneAdObject(win[name], 0); } catch {}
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
                        if (data && typeof data === 'object') pruneAdObject(data, 0);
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
                    if (
                        result &&
                        typeof result === 'object' &&
                        typeof text === 'string' &&
                        text.length > 150 &&
                        ENFORCE_JSON_FAST_RE.test(text)
                    ) {
                        stripEnforcementPayload(result, 0);
                    }
                } catch {}
                return result;
            };
            wrappedParse.__supratubeTrapped = true;
            try { Object.defineProperty(jsonObj, 'parse', { value: wrappedParse, configurable: true, writable: true }); }
            catch { jsonObj.parse = wrappedParse; }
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
        const _assign = Object.assign;
        const patchedAssign = function () {
            const res = _assign.apply(this, arguments);
            try {
                if (res && typeof res === 'object') {
                    const cpc = res.contentPlaybackContext;
                    if (cpc && typeof cpc === 'object' && cpc.isInlinePlaybackNoAd !== true) {
                        cpc.isInlinePlaybackNoAd = true;
                    }
                }
            } catch {}
            return res;
        };
        try { Object.defineProperty(Object, 'assign', { value: patchedAssign, configurable: true, writable: true }); }
        catch { Object.assign = patchedAssign; }
    } catch {}

    try {
        const origFetch = win.fetch;
        if (typeof origFetch === 'function') {
            win.fetch = function (input, init) {
                let url = '';
                try { url = typeof input === 'string' ? input : (input?.url || ''); } catch {}
                try {
                    if (API_PRUNE_RE.test(url) && init && typeof init.body === 'string') {
                        const nb = injectNoAdContextBody(init.body);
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
                                pruneAdObject(parsed, 0);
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
                        const nb = injectNoAdContextBody(body);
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
                                    pruneAdObject(data, 0);
                                    const clean = JSON.stringify(data);
                                    Object.defineProperty(this, 'responseText', { value: clean, configurable: true });
                                    Object.defineProperty(this, 'response', { value: clean, configurable: true });
                                }
                            } else if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
                                pruneAdObject(this.response, 0);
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

    // Step D: throttled player hard-block recovery
    let needsPlayerRecovery = killedPlayerBlock;
    if (!needsPlayerRecovery && activePlayer?.getPlayerResponse) {
        try {
            const pr = activePlayer.getPlayerResponse();
            const ps = pr?.playabilityStatus;
            const errScreen = ps?.errorScreen;
            if (ps?.status === 'UNPLAYABLE' && !errScreen?.playerCaptchaViewModel) {
                const errRaw = JSON.stringify(errScreen || {});
                if (ENFORCE_HINT_RE.test(errRaw) || isAntiAdblockText(errRaw)) {
                    needsPlayerRecovery = true;
                }
            }
        } catch {}
    }
    if (needsPlayerRecovery && activePlayer && typeof activePlayer.loadVideoById === 'function' && win) {
        const vid = String(videoId || activePlayer.getVideoData?.()?.video_id || '').trim();
        if (vid) {
            const rec = win.__supratubeAntiAdblockRecovery || { vid: '', count: 0, lastTs: 0 };
            const now = Date.now();
            if (rec.vid !== vid || (rec.count < 2 && now - rec.lastTs > 4000)) {
                win.__supratubeAntiAdblockRecovery = {
                    vid,
                    count: rec.vid === vid ? rec.count + 1 : 1,
                    lastTs: now
                };
                try {
                    activePlayer.loadVideoById(vid, Math.floor(Number(activeVideo?.currentTime) || 0));
                } catch {}
            }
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
