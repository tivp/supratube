import test from 'node:test';
import assert from 'node:assert/strict';
import {
    isAdItem,
    pruneAdObject,
    stripEnforcementPayload,
    isAntiAdblockText,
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
