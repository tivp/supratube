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
    reclaimOffscreenShorts,
    restoreReclaimedShorts,
    reclaimYouTubeMedia,
    ensureWatchPlayerReady,
    createYouTubeOptimizerController
} from '../modules/shorts-boost.js';

test('resolveYtOptimizerEnabled defaults true, respects explicit toggle, and migrates legacy all-off settings', () => {
    assert.equal(resolveYtOptimizerEnabled(undefined), true);
    assert.equal(resolveYtOptimizerEnabled({}), true);
    assert.equal(resolveYtOptimizerEnabled({ ytOptimizer: true }), true);
    assert.equal(resolveYtOptimizerEnabled({ ytOptimizer: false }), false);
    assert.equal(resolveYtOptimizerEnabled({ platformLite: false, shortsBoost: false, watchBoost: false }), false);
    assert.equal(resolveYtOptimizerEnabled({ platformLite: false, shortsBoost: true, watchBoost: false }), true);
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

test('installFastCodecGuard drops av01 on Watch and Shorts when enabled, allows avc1/vp9, and restores when disabled', () => {
    class FakeMedia {
        canPlayType(type) {
            return type ? 'probably' : '';
        }
    }
    const win = {
        location: { pathname: '/watch' },
        MediaSource: { isTypeSupported: () => true },
        HTMLMediaElement: FakeMedia
    };
    let enabled = true;
    assert.equal(installFastCodecGuard({ win, isEnabled: () => enabled }), true);
    assert.equal(installFastCodecGuard({ win, isEnabled: () => enabled }), false); // idempotent

    const m = new FakeMedia();
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="avc1.640028"'), true);
    assert.equal(win.MediaSource.isTypeSupported('video/webm; codecs="vp9"'), true);
    assert.equal(m.canPlayType('video/mp4; codecs="av01.0.05M.08"'), '');
    assert.equal(m.canPlayType('video/mp4; codecs="avc1.640028"'), 'probably');

    win.location.pathname = '/shorts/fast123';
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);

    enabled = false;
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
    assert.equal(m.canPlayType('video/mp4; codecs="av01.0.05M.08"'), 'probably');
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

test('reclaimOffscreenShorts hides distant reels, pauses/evicts distant stray videos, and restores cleanly', () => {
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
    const reels = Array.from({ length: 6 }, (_, i) => {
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
    assert.equal(stats.evicted, 3);
    assert.equal(reels[0].vid.removedSrc, false);
    assert.equal(reels[1].el.style.visibility, '');
    assert.equal(reels[2].el.style.visibility, 'hidden');
    assert.equal(reels[3].vid.removedSrc, true);
    assert.equal(reels[3].vid.loadCalls, 1);
    assert.equal(img.decoding, 'async');
    assert.equal(img.loading, 'lazy');

    assert.equal(restoreReclaimedShorts(doc), 4);
    assert.equal(reels[2].el.style.visibility, '');
    assert.equal(reels[2].el.dataset.stReclaimed, undefined);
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
