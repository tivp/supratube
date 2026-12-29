import test from 'node:test';
import assert from 'node:assert/strict';
import {
    isAdItem,
    isAdPlaying,
    pruneAdObject,
    stripEnforcementPayload,
    isAntiAdblockText,
    resolveAdBlockEnabled,
    getAntiAdblockRotator,
    transformPlayerPayload,
    isRecoverablePlayabilityBlock,
    injectAdStyles,
    syncAdStylesState,
    installLayer0AdPrune,
    dismissEnforcement,
    trySkipAd
} from '../modules/adblock.js';

test('isAdItem detects direct and wrapped ad renderers', () => {
    assert.equal(isAdItem({ adSlotRenderer: {} }), true);
    assert.equal(isAdItem({ richItemRenderer: { content: { displayAdRenderer: {} } } }), true);
    assert.equal(isAdItem({ videoRenderer: { videoId: '123' } }), false);
    assert.equal(isAdItem(null), false);
});

test('pruneAdObject removes adPlacements, playerAds, enforcement modals, and feed ad arrays', () => {
    const payload = {
        adPlacements: [{ id: 1 }],
        playerAds: [{ id: 2 }],
        auxiliaryUi: {
            messageRenderers: {
                enforcementMessageViewModel: { title: 'blocked' },
                keepMe: true
            }
        },
        contents: [
            { videoRenderer: { videoId: 'ok1' } },
            { richItemRenderer: { content: { adSlotRenderer: { id: 'ad1' } } } },
            { videoRenderer: { videoId: 'ok2' } }
        ],
        entries: [
            { command: { reelWatchEndpoint: { videoId: 'shortOk' } } },
            { command: { reelWatchEndpoint: { videoId: 'shortAd', adClientParams: { isAd: true } } } }
        ]
    };

    pruneAdObject(payload);
    assert.equal('adPlacements' in payload, false);
    assert.equal('playerAds' in payload, false);
    assert.equal('enforcementMessageViewModel' in payload.auxiliaryUi.messageRenderers, false);
    assert.equal(payload.auxiliaryUi.messageRenderers.keepMe, true);
    assert.equal(payload.contents.length, 2);
    assert.deepEqual(payload.contents.map(c => c.videoRenderer.videoId), ['ok1', 'ok2']);
    assert.deepEqual(payload.entries.map(e => e.command.reelWatchEndpoint.videoId), ['shortOk']);
});

test('resolveAdBlockEnabled defaults true, respects adSkip, and migrates legacy antiAdblock:false', () => {
    assert.equal(resolveAdBlockEnabled(undefined), true);
    assert.equal(resolveAdBlockEnabled({}), true);
    assert.equal(resolveAdBlockEnabled({ adSkip: true }), true);
    assert.equal(resolveAdBlockEnabled({ adSkip: false }), false);
    assert.equal(resolveAdBlockEnabled({ adSkip: true, antiAdblock: false }), true);
    assert.equal(resolveAdBlockEnabled({ antiAdblock: false }), false);
    assert.equal(resolveAdBlockEnabled({ enabled: false, adSkip: true }), false);
});

test('injectAdStyles scopes rules under html[data-supratube-adblock="1"] and toggles live via syncAdStylesState', () => {
    const appended = [];
    const doc = {
        documentElement: { dataset: {} },
        head: { appendChild: el => appended.push(el) },
        getElementById: () => null,
        createElement: () => ({ id: '', textContent: '' })
    };
    injectAdStyles(doc, true);
    assert.equal(doc.documentElement.dataset.supratubeAdblock, '1');
    assert.equal(appended.length, 1);
    assert.match(appended[0].textContent, /html\[data-supratube-adblock="1"\] ytd-ad-slot-renderer/);
    syncAdStylesState(doc, false);
    assert.equal(doc.documentElement.dataset.supratubeAdblock, undefined);
    syncAdStylesState(doc, true);
    assert.equal(doc.documentElement.dataset.supratubeAdblock, '1');
});

test('trySkipAd speeds up unskippable ad at 16x muted and restores volume/rate after ad ends', () => {
    const video = { playbackRate: 1, muted: false, volume: 0.75, duration: 15, currentTime: 2 };
    let adActive = true;
    const player = {
        classList: { contains: cls => adActive && cls === 'ad-showing' },
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const state = { adSpeedActive: false, prevVolume: 1 };

    trySkipAd({ enabled: true, player, video, state, doc: null, win: {} });
    assert.equal(state.adSpeedActive, true);
    assert.equal(state.prevVolume, 0.75);
    assert.equal(video.playbackRate, 16);
    assert.equal(video.muted, true);

    adActive = false;
    trySkipAd({ enabled: true, player, video, state, doc: null, win: {} });
    assert.equal(state.adSpeedActive, false);
    assert.equal(video.playbackRate, 1);
    assert.equal(video.muted, false);
    assert.equal(video.volume, 0.75);
});

test('stripEnforcementPayload removes modern bkaEnforcement and enforcement actions while keeping normal dialogs', () => {
    const payload = {
        auxiliaryUi: {
            messageRenderers: {
                bkaEnforcementMessageViewModel: { isVisible: true },
                enforcementMessageViewModel: { title: 'blocked' },
                adBlockMessageViewModel: { title: 'blocked2' },
                safeNotice: { ok: 1 }
            }
        },
        actions: [
            { openPopupAction: { popup: { enforcementMessageViewModel: { text: 'Ad blockers violate terms' } } } },
            { showDialogCommand: { dialog: { dialogViewModel: { title: '¿Cuál de estas extensiones tiene? AdBlock Plus uBlock Origin' } } } },
            { openPopupAction: { popup: { confirmDialogRenderer: { title: 'Guardar en lista de reproducción' } } } }
        ]
    };

    assert.equal(stripEnforcementPayload(payload), true);
    assert.equal('bkaEnforcementMessageViewModel' in payload.auxiliaryUi.messageRenderers, false);
    assert.equal('enforcementMessageViewModel' in payload.auxiliaryUi.messageRenderers, false);
    assert.equal('adBlockMessageViewModel' in payload.auxiliaryUi.messageRenderers, false);
    assert.equal(payload.auxiliaryUi.messageRenderers.safeNotice.ok, 1);
    assert.equal(payload.actions.length, 1);
    assert.equal(payload.actions[0].openPopupAction.popup.confirmDialogRenderer.title, 'Guardar en lista de reproducción');
    assert.equal(isAntiAdblockText('¿Cuál de estas extensiones tiene? AdBlock AdBlock Plus uBlock Origin Otros'), true);
    assert.equal(isAntiAdblockText('Guardar en lista de reproducción'), false);
});

test('installLayer0AdPrune traps ytInitialPlayerResponse and JSON.parse enforcement payloads without patching ytInitialData or Promise.prototype.then', async () => {
    class FakePromise {
        constructor(v) { this.v = v; }
    }
    const origThen = function (onFulfilled) {
        return typeof onFulfilled === 'function' ? onFulfilled(this.v) : this.v;
    };
    FakePromise.prototype.then = origThen;
    const fakeJson = { parse: JSON.parse };
    const initialDataObj = { auxiliaryUi: { messageRenderers: { bkaEnforcementMessageViewModel: { isVisible: true } } } };
    const fakeWin = {
        ytInitialData: initialDataObj,
        ytInitialPlayerResponse: { adPlacements: [{ id: 1 }] },
        JSON: fakeJson,
        Promise: FakePromise
    };

    installLayer0AdPrune(fakeWin);
    const raw = JSON.stringify({
        pad: 'x'.repeat(180),
        actions: [{ openPopupAction: { popup: { enforcementMessageViewModel: { message: 'Ad blocker detected' } } } }],
        keep: true
    });
    const parsed = fakeWin.JSON.parse(raw);
    assert.equal(parsed.keep, true);
    assert.equal(fakeWin.__supratubeLayer0Pruned, true);
    assert.equal('adPlacements' in fakeWin.ytInitialPlayerResponse, false);
    assert.equal(fakeWin.ytInitialData, initialDataObj);
    assert.equal(fakeWin.Promise.prototype.then, origThen);
});

test('dismissEnforcement kills allowlist wizard modal without clicking unsafe buttons, keeps ytd-popup-container, and resumes video', () => {
    let allowClicked = false;
    let refreshClicked = false;
    let dialogRemoved = false;
    let popupContainerRemoved = false;
    let backdropRemoved = false;
    let backdropAttrRemoved = false;
    let playCalls = 0;

    const popupContainer = {
        tagName: 'YTD-POPUP-CONTAINER',
        remove() { popupContainerRemoved = true; }
    };
    const wizardDialog = {
        tagName: 'TP-YT-PAPER-DIALOG',
        style: {},
        textContent: '¿Cuál de estas extensiones tiene? AdBlock AdBlock Plus uBlock Origin Otros Actualizar página',
        querySelector: () => null,
        querySelectorAll: sel => {
            if (sel.includes('aria-label')) {
                return [
                    { textContent: 'Permitir anuncios de YouTube', getAttribute: () => 'Cerrar', click() { allowClicked = true; } },
                    { textContent: 'Actualizar página', getAttribute: () => 'Actualizar', click() { refreshClicked = true; } }
                ];
            }
            return [];
        },
        closest: sel => (sel.includes('tp-yt-paper-dialog') ? wizardDialog : popupContainer),
        remove() { dialogRemoved = true; }
    };
    const safeDialog = {
        tagName: 'TP-YT-PAPER-DIALOG',
        style: {},
        textContent: 'Guardar en lista de reproducción · Ver más tarde',
        removed: false,
        querySelector: () => null,
        querySelectorAll: () => [],
        remove() { this.removed = true; }
    };
    const backdrop = {
        tagName: 'TP-YT-IRON-OVERLAY-BACKDROP',
        removeAttribute(k) { if (k === 'opened') backdropAttrRemoved = true; },
        remove() { backdropRemoved = true; }
    };
    const video = {
        paused: true,
        ended: false,
        currentTime: 12,
        play() { playCalls++; return Promise.resolve(); }
    };
    const doc = {
        documentElement: { style: { overflow: 'hidden', overflowY: 'hidden' } },
        body: { style: { overflow: 'hidden', overflowY: 'hidden' } },
        getElementById: () => null,
        querySelector: sel => (sel === 'tp-yt-iron-overlay-backdrop' ? backdrop : null),
        querySelectorAll: sel => {
            if (sel.includes('tp-yt-paper-dialog')) return [wizardDialog, safeDialog];
            if (sel === 'tp-yt-iron-overlay-backdrop') return [backdrop];
            return [];
        }
    };
    const win = {
        yt: { config_: { openPopupConfig: { supportedPopups: { adBlockMessageViewModel: true, bkaEnforcementDialog: true, keepPlaylist: true } } } },
        ytcfg: { data_: { PLAYER_VARS: { ad3_module: '1' }, EXPERIMENT_FLAGS: { web_enable_ad_enforcement: true } } },
        setTimeout: () => 0
    };

    const killed = dismissEnforcement(doc, win, { video });
    assert.equal(killed, true);
    assert.equal(dialogRemoved, true);
    assert.equal(popupContainerRemoved, false);
    assert.equal(safeDialog.removed, false);
    assert.equal(allowClicked, false);
    assert.equal(refreshClicked, false);
    assert.equal(backdropAttrRemoved, true);
    assert.equal(backdropRemoved, true);
    assert.equal(doc.documentElement.style.overflow, '');
    assert.equal(doc.body.style.overflow, '');
    assert.equal(playCalls, 1);
    assert.equal(win.yt.config_.openPopupConfig.supportedPopups.adBlockMessageViewModel, false);
    assert.equal(win.yt.config_.openPopupConfig.supportedPopups.bkaEnforcementDialog, false);
    assert.equal(win.yt.config_.openPopupConfig.supportedPopups.keepPlaylist, true);
    assert.equal(win.ytcfg.data_.PLAYER_VARS.ad3_module, '0');
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.web_enable_ad_enforcement, false);
});

test('dismissEnforcement recovers hard-blocked player via throttled loadVideoById without infinite loop', () => {
    const loads = [];
    const errOverlay = {
        tagName: 'YT-PLAYABILITY-ERROR-SUPPORTED-RENDERERS',
        textContent: 'Los bloqueadores de anuncios infringen las condiciones del servicio de YouTube',
        removed: false,
        querySelector: () => ({ tagName: 'YTD-ENFORCEMENT-MESSAGE-VIEW-MODEL' }),
        querySelectorAll: () => [],
        closest: () => null,
        remove() { this.removed = true; }
    };
    const video = { paused: true, ended: false, currentTime: 47.8, play: () => Promise.resolve() };
    const player = {
        loadVideoById(vid, startSec) { loads.push({ vid, startSec }); },
        getVideoData: () => ({ video_id: 'UZKQAIE1-Zs' }),
        querySelector: sel => (sel === 'video' ? video : null)
    };
    const doc = {
        documentElement: { style: {} },
        body: { style: {} },
        getElementById: () => player,
        querySelector: () => null,
        querySelectorAll: sel => (sel === 'yt-playability-error-supported-renderers' ? [errOverlay] : [])
    };
    const win = { setTimeout: () => 0 };

    assert.equal(dismissEnforcement(doc, win, { player, video }), true);
    assert.equal(errOverlay.removed, true);
    assert.deepEqual(loads, [{ vid: 'UZKQAIE1-Zs', startSec: 47 }]);

    // Second immediate tick must be throttled and NOT reload infinitely:
    assert.equal(dismissEnforcement(doc, win, { player, video }), true);
    assert.equal(loads.length, 1);
});

test('transformPlayerPayload rotates all 6 bypass profiles cleanly without corrupting playlists, telemetry, YAHI, or comments', () => {
    const nextReq = {
        params: 'outerNextParam',
        context: { client: { clientName: 'WEB', configInfo: { appInstallData: 'secret' } } },
        playerRequest: {
            videoId: 'UZKQAIE1-Zs',
            playlistId: 'PL123',
            playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs&list=PL123' } }
        }
    };
    assert.equal(transformPlayerPayload(nextReq, 'param_first', { inPlaylist: true }), true);
    assert.equal(nextReq.params, 'outerNextParam');
    assert.equal(nextReq.playerRequest.params, 'eAFgAQ');
    assert.equal('appInstallData' in nextReq.context.client.configInfo, false);
    assert.equal(nextReq.playerRequest.playbackContext.contentPlaybackContext.referer.endsWith('#reloadxhr'), true);

    assert.equal(transformPlayerPayload(nextReq, 'oaeb', { inPlaylist: true }), true);
    assert.equal(nextReq.playerRequest.params, 'oAEBogYBLg');

    assert.equal(transformPlayerPayload(nextReq, 'param_second', { inPlaylist: true }), true);
    assert.equal(nextReq.playerRequest.params, '8AUB');
    assert.equal(nextReq.context.client.clientScreen, undefined);

    const watchReq = {
        videoId: 'UZKQAIE1-Zs',
        context: { client: { clientName: 'WEB' } },
        playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs' } }
    };
    assert.equal(transformPlayerPayload(watchReq, 'client_screen', { inPlaylist: false }), true);
    assert.equal(watchReq.context.client.clientScreen, 'CHANNEL');
    assert.equal(transformPlayerPayload(watchReq, 'pyv', { inPlaylist: false }), true);
    assert.equal(watchReq.playbackContext.adPlaybackContext.pyv, true);
    assert.equal(transformPlayerPayload(watchReq, 'ad_type', { inPlaylist: false }), true);
    assert.equal(watchReq.playbackContext.adPlaybackContext.adType, 'AD_TYPE_INSTREAM');
    assert.equal(watchReq.playbackContext.adPlaybackContext.pyv, undefined);
    assert.equal(
        watchReq.playbackContext.contentPlaybackContext.referer.split('#reloadxhr').length - 1,
        1
    );
    assert.equal(transformPlayerPayload(watchReq, 'none'), false);

    const telemetryReq = {
        context: { client: { clientName: 'WEB' } },
        playbackContext: { vis: 0 }
    };
    assert.equal(transformPlayerPayload(telemetryReq, 'param_first'), false);

    const yahiReq = {
        params: 'YAHIAQM',
        context: { client: { clientName: 'WEB' } },
        playbackContext: { contentPlaybackContext: {} }
    };
    assert.equal(transformPlayerPayload(yahiReq, 'param_first'), false);
    assert.equal(yahiReq.params, 'YAHIAQM');

    const commentReq = { createCommentParams: 'abc', context: { client: { clientName: 'WEB' } }, playbackContext: {} };
    assert.equal(transformPlayerPayload(commentReq, 'param_first'), false);
});

test('isRecoverablePlayabilityBlock targets 3037019/UNPLAYABLE while preserving real unavailable/captcha screens', () => {
    assert.equal(isRecoverablePlayabilityBlock({ status: 'UNPLAYABLE', errorScreen: {} }), true);
    assert.equal(isRecoverablePlayabilityBlock({ status: 'ERROR' }, 'Hubo un problema. Vuelve a intentarlo más tarde. 282054944'), true);
    assert.equal(isRecoverablePlayabilityBlock({ status: 'ERROR' }, 'Something went wrong. Please try again later.'), true);
    assert.equal(isRecoverablePlayabilityBlock({ status: 'LOGIN_REQUIRED' }), false);
    assert.equal(isRecoverablePlayabilityBlock({ status: 'CONTENT_CHECK_REQUIRED' }), false);
    assert.equal(isRecoverablePlayabilityBlock({ status: 'UNPLAYABLE', errorScreen: { playerCaptchaViewModel: {} } }), false);
    assert.equal(isRecoverablePlayabilityBlock({ status: 'UNPLAYABLE' }, 'https://support.google.com/youtube/answer/2802245'), false);
});

test('installLayer0AdPrune shields google_ad_status, shortens 17s delay, skips toxic isInlinePlaybackNoAd, and disables cleanly when adSkip:false', async () => {
    const sentBodies = [];
    const timerDelays = [];
    const dataset = { supratubeSettings: JSON.stringify({ adSkip: false }) };
    const fakeWin = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs', search: '?v=UZKQAIE1-Zs' },
        document: { documentElement: { dataset } },
        JSON: { parse: JSON.parse, stringify: JSON.stringify },
        Promise,
        setTimeout: (_cb, ms) => { timerDelays.push(ms); return 1; },
        fetch: async (_url, init) => {
            sentBodies.push(init?.body || '');
            return {
                ok: true,
                status: 200,
                statusText: 'OK',
                headers: new Headers({ 'content-type': 'application/json' }),
                clone() {
                    return {
                        text: async () => JSON.stringify({
                            adPlacements: [{ keepWhenOff: true }],
                            auxiliaryUi: { messageRenderers: { bkaEnforcementMessageViewModel: { isVisible: true } } }
                        })
                    };
                }
            };
        }
    };

    installLayer0AdPrune(fakeWin);
    assert.equal(fakeWin.google_ad_status, 1);

    // OFF: skips 17s shortening, outbound rotation, ad pruning, and enforcement stripping
    const nativeFn = Object.getOwnPropertyDescriptor(Math, 'abs').value;
    fakeWin.setTimeout(nativeFn, 17000);
    assert.equal(timerDelays[0], 17000);

    const reqBody = JSON.stringify({ context: { client: { clientName: 'WEB' } }, playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs' } } });
    const offResp = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/player', { method: 'POST', body: reqBody });
    const offParsed = JSON.parse(await offResp.text());
    assert.equal(sentBodies[0].includes('isInlinePlaybackNoAd'), false);
    assert.equal(sentBodies[0].includes('eAFgAQ'), false);
    assert.equal(Array.isArray(offParsed.adPlacements), true);
    assert.equal('bkaEnforcementMessageViewModel' in offParsed.auxiliaryUi.messageRenderers, true);

    // ON: shortens 17s delay and strips both ads and enforcement payloads
    dataset.supratubeSettings = JSON.stringify({ adSkip: true });
    fakeWin.setTimeout(nativeFn, 17000);
    assert.equal(timerDelays[1], 17);
    const onResp = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/player', { method: 'POST', body: reqBody });
    const onParsed = JSON.parse(await onResp.text());
    assert.equal(sentBodies[1].includes('isInlinePlaybackNoAd'), false);
    assert.equal(sentBodies[1].includes('eAFgAQ'), true);
    assert.equal('adPlacements' in onParsed, false);
    assert.equal('bkaEnforcementMessageViewModel' in onParsed.auxiliaryUi.messageRenderers, false);
});

test('dismissEnforcement rotates out of 3037019 error screen natively and caps at one final reload', () => {
    const loads = [];
    const mounted = new Map();
    const mk = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        src: '',
        textContent: '',
        style: {},
        children: [],
        setAttribute() {},
        removeAttribute() {},
        addEventListener() {},
        appendChild(c) {
            this.children.push(c);
            if (c.id) mounted.set(c.id, c);
            return c;
        },
        remove() { if (this.id) mounted.delete(this.id); }
    });

    const errScreen = {
        tagName: 'YT-PLAYABILITY-ERROR-SUPPORTED-RENDERERS',
        style: {},
        textContent: 'Hubo un problema. Vuelve a intentarlo más tarde. 282054944 Más información',
        querySelector: () => null,
        querySelectorAll: () => [],
        remove() {}
    };
    const video = { paused: true, ended: false, currentTime: 23.4, play: () => Promise.resolve() };
    const player = {
        ...mk('div'),
        loadVideoById(vid, sec) { loads.push({ vid, sec }); },
        getVideoData: () => ({ video_id: 'UZKQAIE1-Zs' }),
        getPlayerResponse: () => ({ playabilityStatus: { status: 'UNPLAYABLE', errorScreen: {} } }),
        querySelector: sel => (sel === 'video' ? video : null)
    };
    const doc = {
        documentElement: { style: {} },
        body: { style: {} },
        createElement: tag => mk(tag),
        getElementById: id => (id === 'movie_player' ? player : (mounted.get(id) || null)),
        querySelector: sel => (sel.includes('#error-screen') ? errScreen : null),
        querySelectorAll: () => []
    };
    const win = {
        setTimeout: () => 0,
        ytcfg: { data_: { EXPERIMENT_FLAGS: { web_streaming_watch: true, web_enable_ad_enforcement: true } } }
    };

    const rot = getAntiAdblockRotator(win);
    assert.equal(rot.state, 'param_first');
    assert.equal(dismissEnforcement(doc, win, { player, video }), true);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.web_enable_ad_enforcement, false);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.web_streaming_watch, true);
    assert.equal(rot.state, 'param_first');
    assert.equal(errScreen.style.display, 'none');
    assert.deepEqual(loads, [{ vid: 'UZKQAIE1-Zs', sec: 23 }]);

    // After cooldown, advances to oaeb and reloads once:
    rot.lastReloadAt = Date.now() - 5000;
    rot.lastAdvanceAt = Date.now() - 5000;
    assert.equal(dismissEnforcement(doc, win, { player, video }), true);
    assert.equal(rot.state, 'oaeb');
    assert.equal(loads.length, 2);

    // Exhaust all native states -> lands on 'none', reloads at most ONCE more:
    rot.state = 'ad_type';
    rot.lastReloadAt = Date.now() - 5000;
    rot.lastAdvanceAt = Date.now() - 5000;
    assert.equal(dismissEnforcement(doc, win, { player, video }), true);
    assert.equal(rot.state, 'none');
    assert.equal(loads.length, 3);

    // Subsequent ticks in 'none' do NOT reload again (no infinite spam):
    rot.lastReloadAt = Date.now() - 5000;
    assert.equal(dismissEnforcement(doc, win, { player, video }), false);
    assert.equal(loads.length, 3);
});

test('isAntiAdblockText and dismissEnforcement remove "¿El video se interrumpe?" paper toast', () => {
    assert.equal(isAntiAdblockText('¿El video se interrumpe?'), true);
    let toastRemoved = false;
    const toast = {
        tagName: 'TP-YT-PAPER-TOAST',
        textContent: '¿El video se interrumpe?',
        querySelector: () => null,
        closest: sel => (sel === 'tp-yt-paper-toast' ? toast : null),
        remove() { toastRemoved = true; }
    };
    const doc = {
        documentElement: { style: {} },
        body: { style: {} },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: sel => (sel.includes('tp-yt-paper-toast') ? [toast] : [])
    };
    assert.equal(dismissEnforcement(doc, { setTimeout: () => 0 }), true);
    assert.equal(toastRemoved, true);
});

test('installLayer0AdPrune hooks TextEncoder, JSON.stringify, XHR.send (string & array), and JSON.parse fixes without wrapping Request or web_streaming_watch', () => {
    const seenEncoded = [];
    const seenXhrBodies = [];
    class FakeTE {
        encode(str) {
            seenEncoded.push(str);
            return new Uint8Array();
        }
    }
    class FakeRequest {
        constructor(url, init) {
            this.url = url;
            this.body = init?.body;
        }
    }
    class FakeXHR {
        open() {}
        send(body) {
            seenXhrBodies.push(body);
        }
        addEventListener() {}
    }
    const fakeWin = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs', search: '?v=UZKQAIE1-Zs' },
        document: { documentElement: { dataset: { supratubeSettings: JSON.stringify({ adSkip: true }) } } },
        TextEncoder: FakeTE,
        Request: FakeRequest,
        XMLHttpRequest: FakeXHR,
        JSON: { parse: JSON.parse, stringify: JSON.stringify },
        Promise,
        ytcfg: { data_: { EXPERIMENT_FLAGS: { web_streaming_watch: true } } },
        setTimeout: () => 1
    };

    const samplePayload = () => JSON.stringify({
        context: { client: { clientName: 'WEB' } },
        playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs' } }
    });

    // Re-run via a fresh module import query string to bypass process-wide _layer0Installed flag:
    return import('../modules/adblock.js?ch4=1').then(({ installLayer0AdPrune: installFresh, getAntiAdblockRotator: getRot }) => {
        installFresh(fakeWin);
        assert.equal(fakeWin.ytcfg.data_.EXPERIMENT_FLAGS.web_streaming_watch, true);
        assert.equal(fakeWin.Request, FakeRequest);

        // 1. TextEncoder.prototype.encode
        new fakeWin.TextEncoder().encode(samplePayload());
        const teParsed = JSON.parse(seenEncoded[0]);
        assert.equal(teParsed.params, 'eAFgAQ');
        assert.equal(teParsed.playbackContext.params, 'eAFgAQ');

        // 2. JSON.stringify
        const obj = {
            context: { client: { clientName: 'WEB' } },
            playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs' } }
        };
        const outObj = JSON.parse(fakeWin.JSON.stringify(obj));
        assert.equal(outObj.params, 'eAFgAQ');

        // 3. XHR.send (string and array)
        const x1 = new fakeWin.XMLHttpRequest();
        x1.open('POST', 'https://www.youtube.com/youtubei/v1/player');
        x1.send(samplePayload());
        assert.equal(JSON.parse(seenXhrBodies[0]).params, 'eAFgAQ');

        const x2 = new fakeWin.XMLHttpRequest();
        x2.open('POST', 'https://www.youtube.com/youtubei/v1/player');
        x2.send([samplePayload()]);
        assert.equal(JSON.parse(seenXhrBodies[1][0]).params, 'eAFgAQ');

        // 4. JSON.parse param_first muteOnStart/youThereRenderer cleanup
        const parsed1 = fakeWin.JSON.parse(JSON.stringify({
            responseContext: {},
            playabilityStatus: { status: 'OK' },
            playerConfig: { audioConfig: { muteOnStart: true } },
            messages: [{ youThereRenderer: { items: [] } }]
        }));
        assert.equal('muteOnStart' in parsed1.playerConfig.audioConfig, false);
        assert.equal(parsed1.messages.length, 0);

        // 5. JSON.parse ad_type granularVariableSpeedConfig unlock
        getRot(fakeWin).state = 'ad_type';
        const parsed2 = fakeWin.JSON.parse(JSON.stringify({
            responseContext: {},
            playabilityStatus: { status: 'OK' },
            playerConfig: { granularVariableSpeedConfig: { minimumPlaybackRate: 100, maximumPlaybackRate: 100 } }
        }));
        assert.equal(parsed2.playerConfig.granularVariableSpeedConfig.minimumPlaybackRate, 25);
        assert.equal(parsed2.playerConfig.granularVariableSpeedConfig.maximumPlaybackRate, 200);
    });
});

test('installLayer0AdPrune preserves resp.url on pruned get_watch JSON and skips multipart/mixed responses', async () => {
    const jsonResp = new Response(JSON.stringify({ adPlacements: [{ id: 1 }], keep: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=UTF-8' }
    });
    Object.defineProperty(jsonResp, 'url', { value: 'https://www.youtube.com/youtubei/v1/get_watch?prettyPrint=false' });
    const mpResp = new Response('--boundary\r\ncontent-type: application/json\r\n\r\n{}', {
        status: 200,
        headers: { 'content-type': 'multipart/mixed; boundary=boundary' }
    });
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=YL3AFK4j6RQ', pathname: '/watch', search: '?v=YL3AFK4j6RQ' },
        JSON: { parse: JSON.parse, stringify: JSON.stringify },
        fetch: async url => (String(url).includes('multipart=1') ? mpResp : jsonResp),
        document: {
            documentElement: { dataset: {} },
            addEventListener() {}
        }
    };
    installLayer0AdPrune(fakeWin);

    const outJson = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/get_watch?prettyPrint=false');
    assert.equal(outJson.url, 'https://www.youtube.com/youtubei/v1/get_watch?prettyPrint=false');
    const body = await outJson.json();
    assert.equal('adPlacements' in body, false);
    assert.equal(body.keep, 'ok');

    const outMp = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/get_watch?multipart=1');
    assert.equal(outMp, mpResp);
});

test('installLayer0AdPrune fast-skips clean reel_item_watch JSON without re-serializing and still prunes ad entries', async () => {
    const cleanResp = new Response(JSON.stringify({ videoDetails: { videoId: 'okShort1' }, ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=UTF-8' }
    });
    const adResp = new Response(JSON.stringify({
        entries: [
            { command: { reelWatchEndpoint: { videoId: 'keepMe' } } },
            { command: { reelWatchEndpoint: { videoId: 'dropAd', adClientParams: { isAd: true } } } }
        ]
    }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=UTF-8' }
    });
    const fakeWin = {
        location: { href: 'https://www.youtube.com/shorts/okShort1', pathname: '/shorts/okShort1', search: '' },
        JSON: { parse: JSON.parse, stringify: JSON.stringify },
        fetch: async url => (String(url).includes('reel_item_watch') ? cleanResp : adResp),
        document: {
            documentElement: { dataset: {} },
            addEventListener() {}
        }
    };
    installLayer0AdPrune(fakeWin);

    const outClean = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/reel/reel_item_watch?prettyPrint=false');
    assert.equal(outClean, cleanResp);

    const outAd = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/reel/reel_watch_sequence?prettyPrint=false');
    assert.notEqual(outAd, adResp);
    const parsed = await outAd.json();
    assert.deepEqual(parsed.entries.map(e => e.command.reelWatchEndpoint.videoId), ['keepMe']);
});

test('page-hook.js leaves ytcfg, Promise.prototype.then, and Request untouched while applying cosmetic perf flags', async () => {
    const fs = await import('node:fs');
    const vm = await import('node:vm');
    const code = fs.readFileSync(new URL('../page-hook.js', import.meta.url), 'utf8');
    const ytcfgObj = {
        data_: { EXPERIMENT_FLAGS: { web_streaming_watch: true, web_animated_actions: true } },
        set(patch) {
            if (patch?.EXPERIMENT_FLAGS) {
                Object.assign(this.data_.EXPERIMENT_FLAGS, patch.EXPERIMENT_FLAGS);
            }
        }
    };
    const origThen = Promise.prototype.then;
    const fakeWin = {
        top: null,
        self: null,
        ytcfg: ytcfgObj,
        location: { href: 'https://www.youtube.com/', pathname: '/', search: '' },
        localStorage: { getItem: () => null, setItem() {} },
        document: {
            readyState: 'loading',
            documentElement: { dataset: {} },
            addEventListener() {}
        },
        JSON: { parse: JSON.parse, stringify: JSON.stringify },
        setTimeout,
        clearTimeout,
        Promise,
        Node: { prototype: { appendChild: n => n } },
        Element: class {}
    };
    fakeWin.top = fakeWin;
    fakeWin.self = fakeWin;
    vm.runInContext(code, vm.createContext({
        window: fakeWin,
        document: fakeWin.document,
        localStorage: fakeWin.localStorage,
        JSON: fakeWin.JSON,
        setTimeout,
        clearTimeout,
        Promise,
        Set,
        Map,
        WeakMap,
        WeakSet,
        Boolean,
        Date,
        Object,
        Array,
        String,
        Number,
        Function
    }), { filename: 'page-hook.js' });

    assert.equal(fakeWin.ytcfg.data_.EXPERIMENT_FLAGS.web_streaming_watch, true);
    assert.equal(fakeWin.ytcfg.data_.EXPERIMENT_FLAGS.web_animated_actions, false);
    assert.equal(fakeWin.Promise.prototype.then, origThen);
    assert.equal(fakeWin.__supratubeBlankIframeCleaner, undefined);
});

test('dismissEnforcement never removes yt-confirm-dialog-renderer or kicks loadVideoById during ¿Sigues ahí? prompt', () => {
    let removed = 0;
    let loadCalled = 0;
    const confirmDlg = {
        tagName: 'TP-YT-PAPER-DIALOG',
        hidden: false,
        style: {},
        textContent: '¿Sigues ahí? El video está en pausa.',
        hasAttribute: attr => attr === 'opened',
        getAttribute: () => null,
        closest: () => null,
        querySelector: sel => (sel === 'yt-confirm-dialog-renderer' ? { tagName: 'YT-CONFIRM-DIALOG-RENDERER' } : null),
        querySelectorAll: () => [],
        remove() { removed++; }
    };
    const player = {
        contains: () => false,
        getVideoData: () => ({ video_id: 'plVid000001' }),
        getPlayerResponse: () => ({ playabilityStatus: { status: 'ERROR', reason: 'Something went wrong' } }),
        loadVideoById() { loadCalled++; }
    };
    const doc = {
        getElementById: () => player,
        querySelector: () => null,
        querySelectorAll: sel => {
            if (sel.includes('tp-yt-paper-dialog')) return [confirmDlg];
            return [];
        }
    };
    const res = dismissEnforcement(doc, {}, { player, videoId: 'plVid000001' });
    assert.equal(res, false);
    assert.equal(removed, 0);
    assert.equal(loadCalled, 0);
});

test('installLayer0AdPrune wrapped JSON.parse never recurses when dataset.supratubeSettings is set and page-hook did not run first', () => {
    let parseCalls = 0;
    const realParse = JSON.parse.bind(JSON);
    const realStringify = JSON.stringify.bind(JSON);
    const spyParse = function (text, reviver) {
        parseCalls++;
        return realParse(text, reviver);
    };
    const spyStringify = function (value, replacer, space) {
        return realStringify(value, replacer, space);
    };
    const fakeWin = {
        document: {
            documentElement: {
                dataset: {
                    supratubeSettings: JSON.stringify({ enabled: true, adSkip: true })
                }
            }
        },
        JSON: { parse: spyParse, stringify: spyStringify },
        location: {
            pathname: '/watch',
            href: 'https://www.youtube.com/watch?v=aCMZ2qKP0tk',
            search: '?v=aCMZ2qKP0tk'
        }
    };

    installLayer0AdPrune(fakeWin);

    parseCalls = 0;
    const plain = fakeWin.JSON.parse('{"hello":"world","nested":{"ok":true,"count":42}}');
    assert.deepEqual(plain, { hello: 'world', nested: { ok: true, count: 42 } });
    assert.equal(parseCalls, 1);

    parseCalls = 0;
    const playerData = fakeWin.JSON.parse(
        '{"responseContext":{"serviceTrackingParams":[]},"playabilityStatus":{"status":"OK"},"videoDetails":{"videoId":"aCMZ2qKP0tk"}}'
    );
    assert.equal(playerData.playabilityStatus.status, 'OK');
    assert.ok(parseCalls <= 2);
    assert.equal(fakeWin.__supratubeAntiAdblockRot.stickyState, 'param_first');

    const serialized = fakeWin.JSON.stringify({
        context: { client: { clientName: 'WEB' } },
        playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=aCMZ2qKP0tk' } }
    });
    assert.equal(typeof serialized, 'string');
    assert.ok(serialized.includes('eAFgAQ'));
});

test('dismissEnforcement debounces 0.00 s startup buffering, preserves list on playlist reload, and skips stale videoId mismatch', () => {
    const loads = [];
    const video = { paused: false, ended: false, currentTime: 0, readyState: 0, play: () => Promise.resolve() };
    const player = {
        getVideoData: () => ({ video_id: 'plTrack0001' }),
        getPlayerResponse: () => ({ playabilityStatus: { status: 'OK' } }),
        getPlayerStateObject: () => ({ isBuffering: true }),
        getStatsForNerds: () => ({ buffer_health_seconds: '0.00 s', resolution: '0x0' }),
        loadVideoById(arg, sec) { loads.push({ arg, sec }); },
        querySelector: sel => (sel === 'video' ? video : null)
    };
    const doc = {
        documentElement: { style: {} },
        body: { style: {} },
        getElementById: () => player,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const win = {
        location: { search: '?v=plTrack0001&list=RDplTrack0001' },
        setTimeout: () => 0
    };

    // Transient startup buffering must NOT reload:
    assert.equal(dismissEnforcement(doc, win, { player, video, videoId: 'plTrack0001' }), false);
    assert.equal(loads.length, 0);

    // Mismatched videoId during track transition must NOT reload previous track:
    const rot = getAntiAdblockRotator(win);
    rot.zeroBufVid = 'plOld000000';
    rot.zeroBufSince = Date.now() - 6000;
    assert.equal(dismissEnforcement(doc, win, { player, video, videoId: 'plOld000000' }), false);
    assert.equal(loads.length, 0);

    // Sustained >= 4500ms stall on matching videoId reloads WITH playlist context:
    rot.zeroBufVid = 'plTrack0001';
    rot.zeroBufSince = Date.now() - 5000;
    assert.equal(dismissEnforcement(doc, win, { player, video, videoId: 'plTrack0001' }), true);
    assert.equal(loads.length, 1);
    assert.deepEqual(loads[0].arg, {
        videoId: 'plTrack0001',
        startSeconds: 0,
        list: 'RDplTrack0001',
        listType: 'playlist'
    });
});

test('rot clears failing stickyState, never sticks ad_type, and installLayer0AdPrune bypasses __stInternalProbe fetch', async () => {
    const sentBodies = [];
    const fakeWin = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=4qwKCQ4M2Nw&list=RD4qwKCQ4M2Nw', search: '?v=4qwKCQ4M2Nw&list=RD4qwKCQ4M2Nw' },
        document: {
            documentElement: { dataset: { supratubeSettings: JSON.stringify({ adSkip: true }) } },
            querySelector: () => null
        },
        JSON: { parse: JSON.parse, stringify: JSON.stringify },
        Promise,
        setTimeout: () => 1,
        fetch: async (_url, init) => {
            sentBodies.push(init?.body || '');
            return {
                ok: true,
                status: 200,
                statusText: 'OK',
                headers: new Headers({ 'content-type': 'application/json' }),
                clone() {
                    return {
                        text: async () => JSON.stringify({
                            adPlacements: [{ keepProbe: true }],
                            playabilityStatus: { status: 'UNPLAYABLE' }
                        })
                    };
                }
            };
        }
    };

    const { installLayer0AdPrune: installFresh, getAntiAdblockRotator: getRot } = await import('../modules/adblock.js?probe=1');
    installFresh(fakeWin);
    const rot = getRot(fakeWin);

    rot.state = 'param_second';
    rot.markPlayable('4qwKCQ4M2Nw');
    assert.equal(rot.stickyState, 'param_second');
    rot.lastAdvanceAt = 0;
    rot.advanceState(Date.now());
    assert.equal(rot.state, 'pyv');
    assert.equal(rot.stickyState, '');

    rot.state = 'ad_type';
    rot.markPlayable('4qwKCQ4M2Nw');
    assert.equal(rot.stickyState, '');

    rot.state = 'param_first';
    const body = JSON.stringify({
        context: { client: { clientName: 'MWEB' } },
        playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=4qwKCQ4M2Nw' } }
    });
    const probeResp = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/player', {
        method: 'POST',
        body,
        __stInternalProbe: true
    });
    assert.equal(sentBodies[0], body);
    const probeJson = await probeResp.clone().text();
    assert.ok(probeJson.includes('keepProbe'));
    assert.equal(rot.state, 'param_first');
});

test('isAdPlaying ignores hidden residual ad DOM containers', () => {
    const hiddenBar = { hidden: false, style: { display: '' }, offsetParent: null };
    const displayNoneBadge = { hidden: false, style: { display: 'none' }, offsetParent: {} };
    const playerHidden = {
        classList: { contains: () => false },
        querySelector: sel => (sel === '.ytp-ad-persistent-progress-bar-container' ? hiddenBar : (sel === '.ytp-ad-simple-ad-badge' ? displayNoneBadge : null))
    };
    assert.equal(isAdPlaying(playerHidden), false);

    const visibleBadge = { hidden: false, style: { display: '' }, offsetParent: {} };
    const playerVisible = {
        classList: { contains: () => false },
        querySelector: sel => (sel === '.ytp-ad-simple-ad-badge' ? visibleBadge : null)
    };
    assert.equal(isAdPlaying(playerVisible), true);
});
