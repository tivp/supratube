import test from 'node:test';
import assert from 'node:assert/strict';
import {
    isAdItem,
    pruneAdObject,
    stripEnforcementPayload,
    isAntiAdblockText,
    getAntiAdblockRotator,
    transformPlayerPayload,
    isRecoverablePlayabilityBlock,
    clearAntiAdblockFallback,
    installLayer0AdPrune,
    dismissEnforcement,
    injectNoAdContextBody,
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
        ]
    };

    pruneAdObject(payload);
    assert.equal('adPlacements' in payload, false);
    assert.equal('playerAds' in payload, false);
    assert.equal('enforcementMessageViewModel' in payload.auxiliaryUi.messageRenderers, false);
    assert.equal(payload.auxiliaryUi.messageRenderers.keepMe, true);
    assert.equal(payload.contents.length, 2);
    assert.deepEqual(payload.contents.map(c => c.videoRenderer.videoId), ['ok1', 'ok2']);
});

test('injectNoAdContextBody adds isInlinePlaybackNoAd when contentPlaybackContext is present', () => {
    const raw = JSON.stringify({ context: {}, playbackContext: { contentPlaybackContext: { autoCaptionsDefaultOn: false } } });
    const patched = injectNoAdContextBody(raw);
    assert.ok(patched);
    const parsed = JSON.parse(patched);
    assert.equal(parsed.playbackContext.contentPlaybackContext.isInlinePlaybackNoAd, true);
    assert.equal(injectNoAdContextBody(patched), null);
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

test('installLayer0AdPrune traps ytInitialData, JSON.parse enforcement payloads, and Promise onAbnormalityDetected', async () => {
    class FakePromise {
        constructor(v) { this.v = v; }
    }
    FakePromise.prototype.then = function (onFulfilled) {
        return typeof onFulfilled === 'function' ? onFulfilled(this.v) : this.v;
    };
    const fakeJson = { parse: JSON.parse };
    const fakeWin = {
        ytInitialData: { auxiliaryUi: { messageRenderers: { bkaEnforcementMessageViewModel: { isVisible: true } } } },
        ytInitialPlayerResponse: { adPlacements: [{ id: 1 }] },
        JSON: fakeJson,
        Promise: FakePromise
    };

    installLayer0AdPrune(fakeWin);
    // Reset module guard is not exposed, so test directly on a fresh window object if needed:
    // Verify via stripEnforcementPayload on parsed JSON as well when already installed in same process.
    const raw = JSON.stringify({
        pad: 'x'.repeat(180),
        actions: [{ openPopupAction: { popup: { enforcementMessageViewModel: { message: 'Ad blocker detected' } } } }],
        keep: true
    });
    const parsed = fakeWin.JSON.parse(raw);
    assert.equal(parsed.keep, true);
    assert.equal(fakeWin.__supratubeLayer0Pruned, true);
    assert.equal('bkaEnforcementMessageViewModel' in fakeWin.ytInitialData.auxiliaryUi.messageRenderers, false);
    assert.equal('adPlacements' in fakeWin.ytInitialPlayerResponse, false);

    fakeWin.ytInitialData = {
        auxiliaryUi: { messageRenderers: { enforcementMessageViewModel: { blocked: true } } },
        keep: 1
    };
    assert.equal('enforcementMessageViewModel' in fakeWin.ytInitialData.auxiliaryUi.messageRenderers, false);
    assert.equal(fakeWin.ytInitialData.keep, 1);

    let abnormalTriggered = false;
    let normalValue = 0;
    fakeWin.Promise.prototype.then.call(new FakePromise(1), function () {
        const onAbnormalityDetected = () => { abnormalTriggered = true; };
        onAbnormalityDetected();
    });
    fakeWin.Promise.prototype.then.call(new FakePromise(7), v => { normalValue = v; });
    assert.equal(abnormalTriggered, false);
    assert.equal(normalValue, 7);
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

test('transformPlayerPayload rotates all 6 bypass profiles cleanly without corrupting playlists or comments', () => {
    const nextReq = {
        params: 'outerNextParam',
        context: { client: { clientName: 'WEB', configInfo: { appInstallData: 'secret' } } },
        playerRequest: {
            videoId: 'UZKQAIE1-Zs',
            playlistId: 'PL123',
            playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs&list=PL123' } }
        }
    };
    assert.equal(transformPlayerPayload(nextReq, 'eafg', { inPlaylist: true }), true);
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
    assert.equal(transformPlayerPayload(watchReq, 'channel', { inPlaylist: false }), true);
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

    const commentReq = { createCommentParams: 'abc', context: { client: { clientName: 'WEB' } }, playbackContext: {} };
    assert.equal(transformPlayerPayload(commentReq, 'eafg'), false);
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

test('installLayer0AdPrune shields google_ad_status, shortens 17s delay, skips toxic isInlinePlaybackNoAd, and respects adSkip:false', async () => {
    const sentBodies = [];
    const timerDelays = [];
    const fakeWin = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs', search: '?v=UZKQAIE1-Zs' },
        document: { documentElement: { dataset: { supratubeSettings: JSON.stringify({ adSkip: false, antiAdblock: true }) } } },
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
                            adPlacements: [{ keepWhenAdSkipFalse: true }],
                            auxiliaryUi: { messageRenderers: { bkaEnforcementMessageViewModel: { isVisible: true } } }
                        })
                    };
                }
            };
        }
    };

    installLayer0AdPrune(fakeWin);
    assert.equal(fakeWin.google_ad_status, 1);

    const nativeFn = Object.getOwnPropertyDescriptor(Math, 'abs').value;
    fakeWin.setTimeout(nativeFn, 17000);
    assert.equal(timerDelays[0], 17);

    const reqBody = JSON.stringify({ context: { client: { clientName: 'WEB' } }, playbackContext: { contentPlaybackContext: { referer: 'https://www.youtube.com/watch?v=UZKQAIE1-Zs' } } });
    const resp = await fakeWin.fetch('https://www.youtube.com/youtubei/v1/player', { method: 'POST', body: reqBody });
    const parsed = JSON.parse(await resp.text());
    assert.equal(sentBodies[0].includes('isInlinePlaybackNoAd'), false);
    assert.equal(Array.isArray(parsed.adPlacements), true);
    assert.equal('bkaEnforcementMessageViewModel' in parsed.auxiliaryUi.messageRenderers, false);
});

test('dismissEnforcement rotates out of 3037019 error screen and mounts removable youtube-nocookie embed fallback after exhausting profiles', () => {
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
    const win = { setTimeout: () => 0 };

    const rot = getAntiAdblockRotator(win);
    assert.equal(dismissEnforcement(doc, win, { player, video }), true);
    assert.equal(rot.state, 'eafg');
    assert.equal(errScreen.style.display, 'none');
    assert.deepEqual(loads, [{ vid: 'UZKQAIE1-Zs', sec: 23 }]);

    // Simulate all 6 native states exhausted -> mounts youtube-nocookie embed fallback
    rot.state = 'ad_type';
    rot.lastReloadAt = Date.now() - 5000;
    rot.lastAdvanceAt = Date.now() - 5000;
    assert.equal(dismissEnforcement(doc, win, { player, video }), true);
    assert.equal(rot.state, 'embed_fallback');
    const fb = mounted.get('supratube-embed-fallback');
    assert.ok(fb);
    assert.match(fb.children[0]?.src || '', /^https:\/\/www\.youtube-nocookie\.com\/embed\/UZKQAIE1-Zs\?autoplay=1&start=23/);

    clearAntiAdblockFallback(doc);
    assert.equal(mounted.get('supratube-embed-fallback'), undefined);
});
