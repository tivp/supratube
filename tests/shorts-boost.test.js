import test from 'node:test';
import assert from 'node:assert/strict';
import {
    YT_OPT_FLAGS,
    resolveYtOptimizerEnabled,
    applyOptimizerFlags,
    injectOptimizerStyles,
    installFastCodecGuard,
    isYouTubeTelemetryUrl,
    installTelemetrySilencer,
    installHiddenTabTimerThrottle,
    installBlankIframeCleaner,
    injectFastPreconnect,
    detectAv1HardwareSupport,
    reclaimOffscreenShorts,
    warmAdjacentShorts,
    ensureShortsVideoPlaying,
    restoreReclaimedShorts,
    reclaimYouTubeMedia,
    ensureWatchPlayerReady,
    dismissYouTherePrompt,
    createFramePressureMonitor,
    createSettledPlayback,
    createLongPauseDetector,
    createResumePoint,
    createPlaybackRecovery,
    endedEarly,
    createYouTubeOptimizerController
} from '../modules/shorts-boost.js';

test('resolveYtOptimizerEnabled defaults true, respects explicit toggle, and migrates legacy all-off settings', () => {
    assert.equal(resolveYtOptimizerEnabled(undefined), true);
    assert.equal(resolveYtOptimizerEnabled({}), true);
    assert.equal(resolveYtOptimizerEnabled({ ytOptimizer: true }), true);
    assert.equal(resolveYtOptimizerEnabled({ ytOptimizer: false }), false);
    assert.equal(resolveYtOptimizerEnabled({ platformLite: false, shortsBoost: false, watchBoost: false }), false);
    assert.equal(resolveYtOptimizerEnabled({ platformLite: false, shortsBoost: true, watchBoost: false }), true);
    assert.equal(resolveYtOptimizerEnabled({ enabled: false, ytOptimizer: true }), false);
});

test('applyOptimizerFlags disables ambient, cinematics, and animated action flags on ytcfg and yt.config_', () => {
    const win = {
        ytcfg: { data_: { EXPERIMENT_FLAGS: { keep_me: true, web_animated_actions: true } } },
        yt: { config_: { EXPERIMENT_FLAGS: { kevlar_watch_cinematics: true } } }
    };
    assert.equal(applyOptimizerFlags(win), true);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.keep_me, true);
    for (const [k, v] of Object.entries(YT_OPT_FLAGS)) {
        assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS[k], v);
        assert.equal(win.yt.config_.EXPERIMENT_FLAGS[k], v);
    }
});

test('installFastCodecGuard probes hardware AV1 via decodingInfo, allows AV1 on HW GPUs, and blocks AV1 when unsupported', async () => {
    class FakeMedia {
        canPlayType(type) {
            return type ? 'probably' : '';
        }
    }
    const storeHw = new Map();
    const winHw = {
        location: { pathname: '/shorts/fast123' },
        localStorage: { getItem: k => storeHw.get(k) ?? null, setItem: (k, v) => storeHw.set(k, v) },
        navigator: {
            mediaCapabilities: {
                decodingInfo: async () => ({ supported: true, powerEfficient: true })
            }
        },
        MediaSource: { isTypeSupported: () => true },
        ManagedMediaSource: { isTypeSupported: () => true },
        HTMLMediaElement: FakeMedia
    };
    let enabledHw = true;
    assert.equal(installFastCodecGuard({ win: winHw, isEnabled: () => enabledHw }), true);
    assert.equal(installFastCodecGuard({ win: winHw, isEnabled: () => enabledHw }), false); // idempotent
    await Promise.resolve();
    await Promise.resolve();

    const mHw = new FakeMedia();
    assert.equal(winHw.__supratubeAv1Hw, true);
    assert.equal(storeHw.get('supratube_av1_hw'), '1');
    assert.equal(winHw.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
    assert.equal(winHw.ManagedMediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
    assert.equal(mHw.canPlayType('video/mp4; codecs="av01.0.05M.08"'), 'probably');

    // Software-only GPU (powerEfficient: false) -> blocks AV1, allows avc1/vp9, restores when disabled
    const storeSw = new Map();
    const winSw = {
        location: { pathname: '/watch' },
        localStorage: { getItem: k => storeSw.get(k) ?? null, setItem: (k, v) => storeSw.set(k, v) },
        navigator: {
            mediaCapabilities: {
                decodingInfo: async () => ({ supported: true, powerEfficient: false })
            }
        },
        MediaSource: { isTypeSupported: () => true },
        ManagedMediaSource: { isTypeSupported: () => true },
        HTMLMediaElement: class { canPlayType(type) { return type ? 'probably' : ''; } }
    };
    let enabledSw = true;
    assert.equal(installFastCodecGuard({ win: winSw, isEnabled: () => enabledSw }), true);
    await Promise.resolve();
    await Promise.resolve();
    const mSw = new winSw.HTMLMediaElement();
    assert.equal(winSw.__supratubeAv1Hw, false);
    assert.equal(storeSw.get('supratube_av1_hw'), '0');
    assert.equal(winSw.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);
    assert.equal(winSw.ManagedMediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);
    assert.equal(winSw.MediaSource.isTypeSupported('video/mp4; codecs="avc1.640028"'), true);
    assert.equal(winSw.MediaSource.isTypeSupported('video/webm; codecs="vp9"'), true);
    assert.equal(mSw.canPlayType('video/mp4; codecs="av01.0.05M.08"'), '');
    assert.equal(mSw.canPlayType('video/mp4; codecs="avc1.640028"'), 'probably');

    enabledSw = false;
    assert.equal(winSw.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
    assert.equal(mSw.canPlayType('video/mp4; codecs="av01.0.05M.08"'), 'probably');

    // Without MediaCapabilities API and no cached '1' -> falls back to blocking AV1
    const winNoCap = { location: { pathname: '/watch' } };
    assert.equal(detectAv1HardwareSupport(winNoCap), false);
});

test('isYouTubeTelemetryUrl and installTelemetrySilencer block telemetry across sendBeacon, fetch, and XHR while preserving core endpoints', async () => {
    assert.equal(isYouTubeTelemetryUrl('/youtubei/v1/log_event?alt=json'), true);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/api/stats/qoe?cpn=1'), true);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/api/stats/ads?cpn=1'), true);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/ptracking?html5=1'), true);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/pagead/interaction/'), true);
    assert.equal(isYouTubeTelemetryUrl('https://play.google.com/log?format=json'), true);
    assert.equal(isYouTubeTelemetryUrl('https://googleads.g.doubleclick.net/pagead/id'), true);
    assert.equal(isYouTubeTelemetryUrl('/csi_204?s=youtube'), false);
    assert.equal(isYouTubeTelemetryUrl('/generate_204'), false);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/api/stats/watchtime?docid=1'), false);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/api/stats/playback?docid=1'), false);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/youtubei/v1/player'), false);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/youtubei/v1/get_watch'), false);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/youtubei/v1/next'), false);
    assert.equal(isYouTubeTelemetryUrl('https://www.youtube.com/api/timedtext?v=1&lang=es'), false);

    const calls = { beacon: [], fetch: [], xhrOpen: [], xhrSend: [] };
    class FakeXHR {
        constructor() { this.readyState = 0; this.headers = []; }
        open(method, url, asyncFlag) { this.readyState = 1; calls.xhrOpen.push({ method, url, asyncFlag }); }
        setRequestHeader(k, v) { if (this.readyState !== 1) throw new Error('InvalidStateError'); this.headers.push([k, v]); }
        send(body) { calls.xhrSend.push(body); }
    }
    let telOn = true;
    const win = {
        navigator: {
            sendBeacon: (url, data) => { calls.beacon.push({ url, data }); return true; }
        },
        XMLHttpRequest: FakeXHR,
        fetch: async url => { calls.fetch.push(url); return { ok: true, status: 200 }; }
    };

    assert.equal(installTelemetrySilencer({ win, isEnabled: () => telOn }), true);
    assert.equal(installTelemetrySilencer({ win, isEnabled: () => telOn }), false);

    assert.equal(win.navigator.sendBeacon('https://www.youtube.com/api/stats/qoe?cpn=1', 'x'), true);
    assert.equal(calls.beacon.length, 0);
    assert.equal(win.navigator.sendBeacon('https://www.youtube.com/api/stats/watchtime?docid=1', 'x'), true);
    assert.equal(calls.beacon.length, 1);

    const blockedFetch = await win.fetch('https://www.youtube.com/youtubei/v1/log_event?key=1');
    assert.equal(blockedFetch.status, 204);
    assert.equal(calls.fetch.length, 0);
    const allowedFetch = await win.fetch('https://www.youtube.com/youtubei/v1/player');
    assert.equal(allowedFetch.status, 200);
    assert.equal(calls.fetch.length, 1);

    const x1 = new FakeXHR();
    let x1Loaded = false;
    x1.onload = () => { x1Loaded = true; };
    x1.open('POST', 'https://www.youtube.com/ptracking?html5=1', true);
    x1.setRequestHeader('Content-Type', 'application/json');
    x1.send('payload');
    await Promise.resolve();
    assert.equal(calls.xhrOpen[0].url, 'https://www.youtube.com/ptracking?html5=1');
    assert.equal(calls.xhrSend.length, 0);
    assert.equal(x1.status, 200);
    assert.equal(x1Loaded, true);

    const x2 = new FakeXHR();
    x2.open('POST', 'https://www.youtube.com/api/timedtext?v=1&lang=es', true);
    x2.send('ok');
    assert.equal(calls.xhrSend[0], 'ok');

    telOn = false;
    win.navigator.sendBeacon('https://www.youtube.com/api/stats/qoe?cpn=2', 'y');
    assert.equal(calls.beacon.length, 2);
    await win.fetch('https://www.youtube.com/youtubei/v1/log_event?key=2');
    assert.equal(calls.fetch.length, 2);
});

test('installHiddenTabTimerThrottle only throttles <16ms timers while tab is hidden and never wraps foreground calls', () => {
    const scheduled = [];
    let nextId = 1;
    const doc = { hidden: false };
    const win = {
        setTimeout(fn, ms) { scheduled.push({ id: nextId++, fn, ms }); return nextId; },
        setInterval(fn, ms) { scheduled.push({ id: nextId++, fn, ms }); return nextId; }
    };
    let on = true;
    assert.equal(installHiddenTabTimerThrottle({ win, doc, isEnabled: () => on }), true);
    assert.equal(installHiddenTabTimerThrottle({ win, doc, isEnabled: () => on }), false);

    // Foreground: exact fn and exact ms pass straight through
    const fgFn = () => {};
    win.setTimeout(fgFn, 4);
    assert.equal(scheduled[0].fn, fgFn);
    assert.equal(scheduled[0].ms, 4);

    // Hidden: <16ms clamped to 100ms, 17000ms untouched
    doc.hidden = true;
    win.setTimeout(fgFn, 4);
    assert.equal(scheduled[1].fn, fgFn);
    assert.equal(scheduled[1].ms, 100);
    win.setInterval(fgFn, 10);
    assert.equal(scheduled[2].ms, 100);
    win.setTimeout(fgFn, 17000);
    assert.equal(scheduled[3].ms, 17000);

    // Disabled: untouched even when hidden
    on = false;
    win.setTimeout(fgFn, 4);
    assert.equal(scheduled[4].ms, 4);
});

test('installBlankIframeCleaner removes leaked sandboxed about:blank iframes and ignores real frames', () => {
    const handlers = {};
    const doc = {
        addEventListener(type, fn) { handlers[type] = fn; }
    };
    const win = {};
    let enabled = true;
    assert.equal(installBlankIframeCleaner({ win, doc, isEnabled: () => enabled }), true);
    assert.equal(installBlankIframeCleaner({ win, doc, isEnabled: () => enabled }), false);

    let dummyRemoved = 0;
    const dummyIframe = {
        nodeName: 'IFRAME',
        getAttribute: k => (k === 'sandbox' ? 'allow-same-origin' : 'about:blank'),
        remove() { dummyRemoved++; }
    };
    handlers.load({ target: dummyIframe });
    assert.equal(dummyRemoved, 1);

    let realRemoved = 0;
    const realIframe = {
        nodeName: 'IFRAME',
        getAttribute: k => (k === 'sandbox' ? 'allow-same-origin' : 'https://www.youtube.com/embed/abc'),
        remove() { realRemoved++; }
    };
    handlers.load({ target: realIframe });
    assert.equal(realRemoved, 0);

    enabled = false;
    handlers.error({ target: dummyIframe });
    assert.equal(dummyRemoved, 1);
});

test('reclaimOffscreenShorts keeps adjacent reels hot (maxDistance=2, evict>4) and restores cleanly', () => {
    const mkVid = (inShortsPlayer, src) => ({
        paused: false,
        src,
        loadCalls: 0,
        pauseCalls: 0,
        removedSrc: false,
        closest: sel => (inShortsPlayer && sel === '#shorts-player' ? {} : null),
        pause() { this.paused = true; this.pauseCalls++; },
        getAttribute(k) { return k === 'src' ? (this.removedSrc ? '' : src) : ''; },
        removeAttribute(k) { if (k === 'src') { this.removedSrc = true; this.src = ''; } },
        load() { this.loadCalls++; }
    });
    const img = { decoding: '', loading: '' };
    const reels = Array.from({ length: 7 }, (_, i) => {
        const isActive = i === 0;
        const vid = mkVid(isActive, `blob:https://www.youtube.com/${i}`);
        return {
            el: {
                style: { visibility: '' },
                dataset: {},
                hasAttribute: attr => isActive && attr === 'is-active',
                querySelectorAll: sel => (sel === 'video' ? [vid] : (sel === 'img' ? [img] : []))
            },
            vid
        };
    });
    const doc = {
        querySelectorAll: sel => {
            if (sel === 'ytd-reel-video-renderer') return reels.map(r => r.el);
            if (sel === '[data-st-reclaimed="1"]') return reels.map(r => r.el).filter(el => el.dataset.stReclaimed === '1');
            return [];
        }
    };

    const stats = reclaimOffscreenShorts(doc);
    assert.equal(stats.hidden, 4);
    assert.equal(stats.evicted, 2);
    assert.equal(reels[0].vid.removedSrc, false);
    assert.equal(reels[1].el.style.visibility, '');
    assert.equal(reels[2].el.style.visibility, '');
    assert.equal(reels[3].el.style.visibility, 'hidden');
    assert.equal(reels[4].vid.removedSrc, false);
    assert.equal(reels[5].vid.removedSrc, true);
    assert.equal(reels[5].vid.loadCalls, 1);
    assert.equal(img.decoding, 'async');
    assert.equal(img.loading, 'lazy');

    assert.equal(restoreReclaimedShorts(doc), 4);
    assert.equal(reels[3].el.style.visibility, '');
    assert.equal(reels[3].el.dataset.stReclaimed, undefined);
});

test('warmAdjacentShorts un-hides next 2 reels, boosts next image priority, and sets preload=auto without calling load()', () => {
    const mkReel = (active, reclaimed, img, vid) => ({
        style: { visibility: reclaimed ? 'hidden' : '' },
        dataset: reclaimed ? { stReclaimed: '1' } : {},
        hasAttribute: attr => active && attr === 'is-active',
        querySelectorAll: sel => (sel === 'img' ? (img ? [img] : []) : (sel === 'video' ? (vid ? [vid] : []) : []))
    });
    const nextAttrs = {};
    const nextImg = { decoding: '', loading: '', setAttribute: (k, v) => { nextAttrs[k] = v; } };
    const nextVid = { src: 'blob:next', preload: 'metadata', readyState: 1, loadCalls: 0, getAttribute: k => (k === 'src' ? 'blob:next' : ''), load() { this.loadCalls++; } };
    const r0 = mkReel(true, false, null, null);
    const r1 = mkReel(false, true, nextImg, nextVid);
    const r2 = mkReel(false, true, null, null);
    const r3 = mkReel(false, true, null, null);
    const doc = {
        querySelectorAll: sel => (sel.includes('ytd-reel-video-renderer') ? [r0, r1, r2, r3] : [])
    };

    const res = warmAdjacentShorts(doc);
    assert.deepEqual(res, { warmedReels: 2, warmedImages: 1, warmedVideos: 1 });
    assert.equal(r1.style.visibility, '');
    assert.equal(r1.dataset.stReclaimed, undefined);
    assert.equal(r2.style.visibility, '');
    assert.equal(r3.style.visibility, 'hidden');
    assert.equal(nextImg.loading, 'eager');
    assert.equal(nextImg.decoding, 'async');
    assert.equal(nextAttrs.fetchpriority, 'high');
    assert.equal(nextVid.preload, 'auto');
    assert.equal(nextVid.loadCalls, 0);
});

test('ensureShortsVideoPlaying nudges stalled Short at t=0 and skips when playing or user-paused', () => {
    const mkWin = () => {
        const timers = [];
        return {
            timers,
            win: {
                location: { pathname: '/shorts/abc12345678' },
                setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
                clearTimeout() {}
            }
        };
    };

    // Case 1: stalled at t=0, readyState=0 -> nudges player.playVideo and video.play
    const s1 = mkWin();
    let playerPlay = 0;
    let videoPlay = 0;
    const stalledVid = { currentTime: 0, readyState: 0, paused: true, dataset: {}, play: () => { videoPlay++; return Promise.resolve(); } };
    const stalledPlayer = {
        isConnected: true,
        getVideoData: () => ({ video_id: 'abc12345678' }),
        getPlayerState: () => -1,
        querySelector: sel => (sel === 'video' ? stalledVid : null),
        playVideo: () => { playerPlay++; }
    };
    const doc1 = { hidden: false, querySelector: () => stalledPlayer, getElementById: () => stalledPlayer };
    ensureShortsVideoPlaying({ doc: doc1, win: s1.win, videoId: 'abc12345678' });
    assert.equal(s1.timers.length, 2);
    s1.timers[0].fn();
    assert.equal(playerPlay, 1);
    assert.equal(videoPlay, 1);

    // Case 2: already playing -> cancels cleanly without nudging
    const s2 = mkWin();
    let play2 = 0;
    const okVid = { currentTime: 1.2, readyState: 4, paused: false, dataset: {}, play: () => { play2++; } };
    const okPlayer = {
        isConnected: true,
        getVideoData: () => ({ video_id: 'abc12345678' }),
        getPlayerState: () => 1,
        querySelector: () => okVid,
        playVideo: () => { play2++; }
    };
    const doc2 = { hidden: false, querySelector: () => okPlayer, getElementById: () => okPlayer };
    ensureShortsVideoPlaying({ doc: doc2, win: s2.win, videoId: 'abc12345678' });
    s2.timers[0].fn();
    assert.equal(play2, 0);
    assert.equal(s2.win.__supratubeShortsPlayGuard.activeVid, '');

    // Case 3: user paused -> cancels cleanly without nudging
    const s3 = mkWin();
    let play3 = 0;
    const pausedVid = { currentTime: 0.9, readyState: 4, paused: true, dataset: { stUserPaused: '1' }, play: () => { play3++; } };
    const pausedPlayer = {
        isConnected: true,
        getVideoData: () => ({ video_id: 'abc12345678' }),
        getPlayerState: () => 2,
        querySelector: () => pausedVid,
        playVideo: () => { play3++; }
    };
    const doc3 = { hidden: false, querySelector: () => pausedPlayer, getElementById: () => pausedPlayer };
    ensureShortsVideoPlaying({ doc: doc3, win: s3.win, videoId: 'abc12345678' });
    s3.timers[0].fn();
    assert.equal(play3, 0);
    assert.equal(s3.win.__supratubeShortsPlayGuard.activeVid, '');
});

test('reclaimYouTubeMedia prioritizes LCP thumbnail, pauses stray previews, and tags non-player images lazy+async', () => {
    const attrs = {};
    const thumb = { getAttribute: k => attrs[k], setAttribute(k, v) { attrs[k] = v; } };
    const strayVideo = { paused: false, pauseCalls: 0, closest: () => null, pause() { this.paused = true; this.pauseCalls++; } };
    const mainVideo = { paused: false, pauseCalls: 0, closest: sel => (sel === '#movie_player' ? {} : null), pause() { this.paused = true; this.pauseCalls++; } };
    const feedImg = { decoding: '', loading: '', closest: () => null, classList: { contains: () => false } };
    const playerImg = { decoding: '', loading: '', closest: sel => (sel.includes('#movie_player') ? {} : null), classList: { contains: () => false } };
    const doc = {
        querySelector: sel => (sel === '.ytp-cued-thumbnail-overlay-image' ? thumb : null),
        querySelectorAll: sel => {
            if (sel.includes('ytd-channel-video-player-renderer')) return [strayVideo, mainVideo];
            if (sel.includes('ytd-browse img')) return [feedImg, playerImg];
            return [];
        }
    };

    const res = reclaimYouTubeMedia(doc, { isShorts: false });
    assert.equal(res.lcpTagged, true);
    assert.equal(attrs.fetchpriority, 'high');
    assert.equal(attrs.loading, 'eager');
    assert.equal(res.paused, 1);
    assert.equal(strayVideo.pauseCalls, 1);
    assert.equal(mainVideo.pauseCalls, 0);
    assert.equal(res.imgsTagged, 1);
    assert.equal(feedImg.decoding, 'async');
    assert.equal(feedImg.loading, 'lazy');
    assert.equal(playerImg.loading, '');
});

test('createYouTubeOptimizerController unifies CSS, flags, codec guard, telemetry silencer, preconnect, and cleanup', () => {
    const styles = new Map();
    const headNodes = [];
    const doc = {
        documentElement: { dataset: {}, appendChild(el) { styles.set(el.id, el); } },
        head: { appendChild(el) { headNodes.push(el); if (el.id) styles.set(el.id, el); } },
        getElementById: id => styles.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: tag => ({ tagName: String(tag || '').toUpperCase(), id: '', textContent: '', setAttribute() {} }),
        addEventListener() {}
    };
    const win = {
        location: { pathname: '/' },
        ytcfg: { data_: { EXPERIMENT_FLAGS: { kevlar_refresh_on_theme_change: true } } },
        MediaSource: { isTypeSupported: () => true },
        navigator: { sendBeacon: () => true },
        fetch: async () => ({ ok: true, status: 200 }),
        setTimeout: () => 1,
        setInterval: () => 1
    };

    const ctrl = createYouTubeOptimizerController({ doc, win });
    assert.equal(ctrl.tick({ enabled: true, force: true }), true);
    assert.equal(doc.documentElement.dataset.supratubeYtOpt, '1');
    const css = styles.get('supratube-yt-opt-css')?.textContent || '';
    assert.match(css, /will-change:\s*auto/);
    assert.match(css, /content-visibility:\s*auto/);
    assert.match(css, /ytd-moving-thumbnail-renderer/);
    assert.equal(/ytd-reel-video-renderer:not\(\[is-active\]\)/.test(css), false);
    assert.equal(/scroll-behavior:\s*auto/.test(css), false);
    assert.match(css, /overscroll-behavior-y:\s*contain/);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.kevlar_refresh_on_theme_change, false);
    assert.equal(win.__supratubeFastCodecGuard, true);
    assert.equal(win.__supratubeTelemetrySilencer, true);
    assert.equal(win.__supratubeHiddenTimerThrottle, true);
    assert.equal(win.__supratubeBlankIframeCleaner, true);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);
    assert.equal(headNodes.filter(n => n.rel === 'preconnect').length, 2);

    assert.equal(ctrl.tick({ enabled: false }), false);
    assert.equal(doc.documentElement.dataset.supratubeYtOpt, undefined);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
    ctrl.destroy();
});

test('injectFastPreconnect is idempotent and ensureWatchPlayerReady recovers black/stale Watch player safely', () => {
    const links = [];
    const docC = {
        head: { appendChild: el => links.push(el) },
        querySelector: sel => links.find(l => sel.includes(l.href)) || null,
        createElement: () => ({ rel: '', href: '', crossOrigin: '', setAttribute() {} })
    };
    assert.equal(injectFastPreconnect(docC), 2);
    assert.equal(injectFastPreconnect(docC), 0);

    // Case 1: black #movie_player with clientHeight > 0 but empty video and no controls -> kicks at 650ms & reloads once at 3400ms
    const timers = [];
    const store = new Map();
    const kicked = [];
    let reloaded = 0;
    const blackPlayer = {
        isConnected: true,
        clientHeight: 540,
        getVideoData: () => ({ video_id: 'YL3AFK4j6RQ' }),
        querySelector: sel => (sel === 'video' ? { readyState: 0, currentTime: 0, currentSrc: '', src: '', videoWidth: 0 } : null),
        loadVideoById: id => kicked.push(id),
        playVideo() {}
    };
    const doc1 = {
        hidden: false,
        querySelector: sel => {
            if (sel === 'ytd-watch-flexy:not([hidden]) #movie_player') return blackPlayer;
            if (sel.includes('h1')) return {};
            return null;
        },
        getElementById: () => blackPlayer
    };
    const win1 = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=YL3AFK4j6RQ', replace: () => { reloaded++; } },
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout() {},
        sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
    };
    ensureWatchPlayerReady({ doc: doc1, win: win1, videoId: 'YL3AFK4j6RQ' });
    assert.equal(timers.length, 4);

    // Case 2: duplicate call for same videoId does NOT wipe or add timers
    ensureWatchPlayerReady({ doc: doc1, win: win1, videoId: 'YL3AFK4j6RQ' });
    assert.equal(timers.length, 4);

    timers.find(t => t.ms === 650).fn();
    assert.deepEqual(kicked, ['YL3AFK4j6RQ']);
    timers.find(t => t.ms === 3400).fn();
    assert.equal(reloaded, 1);
    timers.find(t => t.ms === 3400).fn();
    assert.equal(reloaded, 1);

    // Case 3: cued thumbnail with controls in unstarted-mode cancels cleanly
    const cuedTimers = [];
    let cuedKicked = 0;
    const cuedPlayer = {
        isConnected: true,
        clientHeight: 540,
        classList: { contains: cls => cls === 'unstarted-mode' },
        getVideoData: () => ({ video_id: 'cuedVid0001' }),
        querySelector: sel => {
            if (sel === 'video') return { readyState: 0, currentTime: 0, currentSrc: '', src: '', videoWidth: 0 };
            if (sel === '.ytp-chrome-bottom') return {};
            if (sel === '.ytp-cued-thumbnail-overlay-image') return {};
            return null;
        },
        loadVideoById: () => { cuedKicked++; }
    };
    const winCued = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=cuedVid0001', replace: () => { cuedKicked += 10; } },
        setTimeout: (fn, ms) => { cuedTimers.push({ fn, ms }); return cuedTimers.length; },
        clearTimeout() {},
        sessionStorage: { getItem: () => null, setItem() {} }
    };
    const docCued = {
        hidden: false,
        querySelector: sel => (sel === 'ytd-watch-flexy:not([hidden]) #movie_player' ? cuedPlayer : null),
        getElementById: () => cuedPlayer
    };
    ensureWatchPlayerReady({ doc: docCued, win: winCued, videoId: 'cuedVid0001' });
    cuedTimers.find(t => t.ms === 650).fn();
    assert.equal(cuedKicked, 0);
    assert.equal(winCued.__supratubeSpaWatchGuard.activeVid, '');

    // Case 4: error UI cancels cleanly
    const errTimers = [];
    let errKicked = 0;
    const errPlayer = {
        isConnected: true,
        clientHeight: 540,
        getVideoData: () => ({ video_id: 'errVid00001' }),
        querySelector: sel => (sel.includes('.ytp-error') ? {} : null),
        loadVideoById: () => { errKicked++; }
    };
    const winErr = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=errVid00001', replace: () => { errKicked += 10; } },
        setTimeout: (fn, ms) => { errTimers.push({ fn, ms }); return errTimers.length; },
        clearTimeout() {},
        sessionStorage: { getItem: () => null, setItem() {} }
    };
    const docErr = {
        hidden: false,
        querySelector: sel => (sel === 'ytd-watch-flexy:not([hidden]) #movie_player' ? errPlayer : null),
        getElementById: () => errPlayer
    };
    ensureWatchPlayerReady({ doc: docErr, win: winErr, videoId: 'errVid00001' });
    errTimers.find(t => t.ms === 650).fn();
    assert.equal(errKicked, 0);
    assert.equal(winErr.__supratubeSpaWatchGuard.activeVid, '');
});

test('injectOptimizerStyles injects scoped CSS only once per document', () => {
    const styles = new Map();
    const doc = {
        head: { appendChild(el) { styles.set(el.id, el); } },
        getElementById: id => styles.get(id) || null,
        createElement: () => ({ id: '', textContent: '' })
    };
    assert.equal(injectOptimizerStyles(doc), true);
    assert.equal(injectOptimizerStyles(doc), false);
    assert.ok(styles.has('supratube-yt-opt-css'));
});

test('dismissYouTherePrompt refreshes _lact, clicks confirm once with throttle, and resumes video', () => {
    let clicked = 0;
    let played = 0;
    let playerPlayCalled = 0;
    const timers = [];
    const confirmBtn = { click() { clicked++; } };
    const dlg = {
        tagName: 'YT-CONFIRM-DIALOG-RENDERER',
        hidden: false,
        style: {},
        textContent: '¿Sigues ahí? El video está en pausa.',
        getAttribute: () => null,
        closest: () => null,
        querySelector: sel => (sel.includes('#confirm-button') ? confirmBtn : null)
    };
    const video = {
        paused: true,
        ended: false,
        dataset: {},
        play() { played++; return Promise.resolve(); }
    };
    const player = {
        querySelector: () => video,
        playVideo() { playerPlayCalled++; }
    };
    const win = {
        _lact: 0,
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout() {}
    };
    const doc = {
        getElementById: () => player,
        querySelector: () => null,
        querySelectorAll: sel => {
            if (sel.includes('yt-confirm-dialog-renderer')) return [dlg];
            return [];
        }
    };

    assert.equal(dismissYouTherePrompt(doc, win, { player, video }), true);
    assert.ok(win._lact > 0);
    assert.equal(clicked, 1);
    assert.equal(dismissYouTherePrompt(doc, win, { player, video }), false);
    assert.equal(clicked, 1);

    timers[0].fn();
    assert.equal(playerPlayCalled, 1);
    assert.equal(played, 1);
});

test('ensureWatchPlayerReady skips loadVideoById and reload when confirm dialog is open or player is paused-mode', () => {
    let loadCalled = 0;
    let replaced = 0;
    const timers = [];
    const dlg = {
        tagName: 'YT-CONFIRM-DIALOG-RENDERER',
        hidden: false,
        style: {},
        textContent: 'Video paused. Continue watching?',
        getAttribute: () => null,
        closest: () => null,
        querySelector: () => null
    };
    const video = { readyState: 0, currentTime: 0, videoWidth: 0, currentSrc: 'blob:1', paused: true, dataset: {} };
    const player = {
        isConnected: true,
        clientHeight: 500,
        classList: { contains: c => c === 'paused-mode' },
        getVideoData: () => ({ video_id: 'plVid000002' }),
        querySelector: sel => (sel === 'video' ? video : null),
        loadVideoById() { loadCalled++; }
    };
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=plVid000002&list=PL123', pathname: '/watch', replace() { replaced++; } },
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout() {},
        sessionStorage: { getItem: () => null, setItem() {} }
    };
    let showDialog = true;
    const doc = {
        hidden: false,
        getElementById: () => player,
        querySelector: sel => (sel === 'ytd-watch-flexy:not([hidden]) #movie_player' ? player : null),
        querySelectorAll: sel => (showDialog && sel.includes('yt-confirm-dialog-renderer') ? [dlg] : [])
    };

    ensureWatchPlayerReady({ doc, win, videoId: 'plVid000002' });
    for (const t of timers) t.fn();
    assert.equal(loadCalled, 0);
    assert.equal(replaced, 0);

    showDialog = false;
    timers.length = 0;
    win.__supratubeSpaWatchGuard.activeVid = '';
    ensureWatchPlayerReady({ doc, win, videoId: 'plVid000002' });
    timers[0].fn();
    assert.equal(loadCalled, 0);
    assert.equal(replaced, 0);
});

test('YT_OPT_CSS scopes wildcard suppression behind frame pressure and createFramePressureMonitor applies hysteresis', () => {
    const styles = new Map();
    const doc = {
        documentElement: { dataset: {} },
        head: { appendChild(el) { styles.set(el.id, el); } },
        getElementById: id => styles.get(id) || null,
        createElement: () => ({ id: '', textContent: '' })
    };
    injectOptimizerStyles(doc);
    const css = styles.get('supratube-yt-opt-css').textContent;
    assert.match(css, /\[data-supratube-frame-pressure="1"\]\s+ytd-browse \*/);
    assert.equal(/html\[data-supratube-yt-opt="1"\]\s+ytd-browse \*/.test(css), false);

    let now = 1000;
    const fp = createFramePressureMonitor({ doc, win: {}, windowSize: 10, strainedAt: 4, easedAt: 1, holdMs: 20000, nowFn: () => now });
    for (let i = 0; i < 6; i++) fp.recordFrame(false, now);
    for (let i = 0; i < 4; i++) fp.recordFrame(true, now);
    assert.equal(fp.isStrained(), true);
    assert.equal(doc.documentElement.dataset.supratubeFramePressure, '1');

    // Recover frames before holdMs expires -> remains strained
    now += 5000;
    for (let i = 0; i < 10; i++) fp.recordFrame(false, now);
    assert.equal(fp.isStrained(), true);

    // After holdMs -> clears dataset flag cleanly
    now += 20000;
    fp.recordFrame(false, now);
    assert.equal(fp.isStrained(), false);
    assert.equal(doc.documentElement.dataset.supratubeFramePressure, undefined);
});

test('Lumtub playback cores: SettledPlayback, LongPause, ResumePoint, PlaybackRecovery, and endedEarly', () => {
    const settled = createSettledPlayback({ neededSec: 5, aheadSec: 10 });
    settled.start();
    assert.equal(settled.observe({ position: 1, playing: true, buffering: false, decoded: true, bufferedEnd: 20, duration: 100 }), false);
    assert.equal(settled.observe({ position: 2.5, playing: true, buffering: false, decoded: true, bufferedEnd: 20, duration: 100 }), false);
    assert.equal(settled.observe({ position: 4.5, playing: true, buffering: false, decoded: true, bufferedEnd: 20, duration: 100 }), false);
    assert.equal(settled.observe({ position: 6.2, playing: true, buffering: false, decoded: true, bufferedEnd: 20, duration: 100 }), true);
    assert.equal(settled.observe({ position: 7.5, playing: true, buffering: false, decoded: true, bufferedEnd: 20, duration: 100 }), false);

    let now = 0;
    const lp = createLongPauseDetector({ afterMs: 10000, nowFn: () => now });
    assert.equal(lp.observe({ playing: false, videoId: 'v1' }), false);
    now = 12000;
    assert.equal(lp.observe({ playing: true, videoId: 'v1' }), true);
    assert.equal(lp.observe({ playing: true, videoId: 'v1' }), false);

    const rp = createResumePoint({ windowMs: 15000, nowFn: () => now });
    now = 0;
    rp.start(20);
    rp.observe(21, 1);
    now = 1000;
    rp.observe(180, 1);
    assert.equal(rp.current(), 180);
    assert.equal(rp.beforeFailure(), 21);
    now = 20000;
    assert.equal(rp.beforeFailure(), 180);

    now = 0;
    const rec = createPlaybackRecovery({ maxAttempts: 2, windowMs: 60000, stallTimeoutMs: 20000, nowFn: () => now });
    assert.equal(rec.tryAttempt(10), true);
    now = 21000;
    assert.equal(rec.isStalled(), true);
    assert.equal(rec.tryAttempt(10), true);
    assert.equal(rec.tryAttempt(10), false);
    assert.equal(endedEarly(40, 120), true);
    assert.equal(endedEarly(118, 120), false);
    assert.equal(endedEarly(10, 20), false);
});
