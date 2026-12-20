import test from 'node:test';
import assert from 'node:assert/strict';
import {
    SHORTS_PERF_FLAGS,
    applyShortsExperimentFlags,
    installPolymerMemoryFix,
    installShortsCpuTamer,
    reclaimOffscreenShorts,
    restoreReclaimedShorts,
    createShortsBoostController,
    installResourceLockRelease,
    reclaimWatchMedia,
    createWatchBoostController,
    installShortsFastCodec,
    installServiceWorkerNeutralizer,
    createPlatformLiteController,
    isYouTubeTelemetryUrl,
    installTelemetrySilencer,
    installComputedStyleCache,
    installStartupIdleDeferrer,
    reclaimPlatformMedia,
    injectFastPreconnect,
    ensureWatchPlayerReady
} from '../modules/shorts-boost.js';

test('applyShortsExperimentFlags disables ambient, cinematics, and animated action flags on ytcfg and yt.config_', () => {
    const win = {
        ytcfg: { data_: { EXPERIMENT_FLAGS: { keep_me: true, web_animated_actions: true } } },
        yt: { config_: { EXPERIMENT_FLAGS: { kevlar_watch_cinematics: true } } }
    };
    assert.equal(applyShortsExperimentFlags(win), true);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.keep_me, true);
    for (const [k, v] of Object.entries(SHORTS_PERF_FLAGS)) {
        assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS[k], v);
        assert.equal(win.yt.config_.EXPERIMENT_FLAGS[k], v);
    }
});

test('installPolymerMemoryFix prevents leaks on detached and continuation elements while keeping connected style-scope nodes', () => {
    class FakeElement {}
    const fakeWin = { Element: FakeElement };
    assert.equal(installPolymerMemoryFix(fakeWin), true);
    assert.equal(installPolymerMemoryFix(fakeWin), false); // idempotent

    const detached = Object.assign(new FakeElement(), {
        nodeName: 'YTD-REEL-VIDEO-RENDERER',
        isConnected: false,
        classList: { length: 0, contains: () => false }
    });
    detached.usePatchedLifecycles = 1;
    assert.equal(detached.usePatchedLifecycles, false);

    const connectedScoped = Object.assign(new FakeElement(), {
        nodeName: 'YTD-REEL-VIDEO-RENDERER',
        isConnected: true,
        classList: { length: 1, contains: cls => cls === 'style-scope' }
    });
    connectedScoped.usePatchedLifecycles = 1;
    assert.equal(connectedScoped.usePatchedLifecycles, 1);

    const continuation = Object.assign(new FakeElement(), {
        nodeName: 'YT-VISIBILITY-MONITOR',
        isConnected: true,
        classList: { length: 1, contains: () => true }
    });
    continuation.usePatchedLifecycles = 1;
    assert.equal(continuation.usePatchedLifecycles, false);

    const classlessAttr = Object.assign(new FakeElement(), {
        nodeName: 'YT-ATTRIBUTED-STRING',
        isConnected: true,
        classList: { length: 0, contains: () => false }
    });
    classlessAttr.usePatchedLifecycles = 1;
    assert.equal(classlessAttr.usePatchedLifecycles, false);
});

test('installShortsCpuTamer throttles hidden <16ms timers, coalesces active /shorts/ timers on rAF, honors clearTimeout, preserves 17000ms, and skips /watch', () => {
    const scheduled = [];
    const cleared = [];
    let rafQueue = [];
    let nextId = 1;
    const listeners = {};
    const doc = {
        hidden: false,
        addEventListener(type, fn) { listeners[type] = fn; }
    };
    const win = {
        location: { pathname: '/shorts/abc123' },
        setTimeout(fn, ms) {
            const id = nextId++;
            scheduled.push({ id, fn, ms, kind: 'timeout' });
            return id;
        },
        setInterval(fn, ms) {
            const id = nextId++;
            scheduled.push({ id, fn, ms, kind: 'interval' });
            return id;
        },
        clearTimeout(id) { cleared.push(id); },
        clearInterval(id) { cleared.push(id); },
        requestAnimationFrame(fn) {
            rafQueue.push(fn);
            return rafQueue.length;
        }
    };

    assert.equal(installShortsCpuTamer({ win, doc, isEnabled: () => true }), true);
    assert.equal(installShortsCpuTamer({ win, doc, isEnabled: () => false }), false); // updates live toggle
    win.__supratubeShortsBoostEnabled = () => true;

    // Preserve 17000ms anti-adblock timer untouched:
    const fn17 = () => {};
    win.setTimeout(fn17, 17000);
    assert.equal(scheduled[0].fn, fn17);
    assert.equal(scheduled[0].ms, 17000);

    // Hidden tab <16ms throttled to 100ms:
    doc.hidden = true;
    win.setTimeout(() => {}, 4);
    assert.equal(scheduled[1].ms, 100);

    // Active playback on /shorts/ coalesces onto rAF and honors clearTimeout:
    doc.hidden = false;
    listeners.timeupdate();
    let ran = 0;
    const idCoalesced = win.setTimeout(() => { ran++; }, 10);
    const idCanceled = win.setTimeout(() => { ran += 100; }, 10);
    // Simulate timer firing during active playback -> queued on rAF:
    scheduled[2].fn();
    scheduled[3].fn();
    assert.equal(ran, 0);
    assert.ok(rafQueue.length >= 1);
    win.clearTimeout(idCanceled);
    const toFlush = rafQueue.slice();
    rafQueue = [];
    for (const cb of toFlush) cb();
    assert.equal(ran, 1);
    assert.ok(idCoalesced > 0);

    // On /watch, passes through directly without wrapping:
    win.location.pathname = '/watch';
    const rawWatchFn = () => {};
    win.setTimeout(rawWatchFn, 5);
    assert.equal(scheduled[scheduled.length - 1].fn, rawWatchFn);
});

test('reclaimOffscreenShorts hides distant reels, pauses only stray non-#shorts-player videos, and restores cleanly', () => {
    const mkVideo = (paused, inShortsPlayer) => ({
        paused,
        pauseCalls: 0,
        closest: sel => (inShortsPlayer && sel === '#shorts-player' ? {} : null),
        pause() { this.paused = true; this.pauseCalls++; }
    });
    const reels = Array.from({ length: 6 }, (_, i) => {
        const isActive = i === 3;
        const vid = i === 3 ? mkVideo(false, true) : (i === 1 ? mkVideo(false, true) : mkVideo(false, false));
        const el = {
            idx: i,
            style: { visibility: '' },
            dataset: {},
            hasAttribute: attr => isActive && attr === 'is-active',
            querySelectorAll: sel => (sel === 'video' ? [vid] : [])
        };
        return { el, vid };
    });
    const doc = {
        querySelectorAll(sel) {
            if (sel === 'ytd-reel-video-renderer') return reels.map(r => r.el);
            if (sel === '[data-st-reclaimed="1"]') return reels.map(r => r.el).filter(el => el.dataset.stReclaimed === '1');
            return [];
        }
    };

    const stats = reclaimOffscreenShorts(doc, { maxDistance: 2 });
    assert.equal(stats.total, 6);
    assert.equal(stats.hidden, 1); // only index 0 (dist 3)
    assert.equal(reels[0].el.style.visibility, 'hidden');
    assert.equal(reels[0].el.dataset.stReclaimed, '1');
    assert.equal(reels[1].el.style.visibility, '');
    assert.equal(reels[3].vid.pauseCalls, 0); // active
    assert.equal(reels[1].vid.pauseCalls, 0); // inside #shorts-player
    assert.equal(reels[0].vid.pauseCalls, 1); // stray offscreen paused
    assert.equal(reels[2].vid.pauseCalls, 1);
    assert.equal(reels[4].vid.pauseCalls, 1);
    assert.equal(reels[5].vid.pauseCalls, 1);
    assert.equal(stats.paused, 4);

    assert.equal(restoreReclaimedShorts(doc), 1);
    assert.equal(reels[0].el.style.visibility, '');
    assert.equal(reels[0].el.dataset.stReclaimed, undefined);
});

test('createShortsBoostController activates on /shorts/, injects scoped CSS, and cleans up on /watch or disable', () => {
    const styles = new Map();
    const doc = {
        documentElement: { dataset: {}, appendChild(el) { styles.set(el.id, el); } },
        head: { appendChild(el) { styles.set(el.id, el); } },
        getElementById: id => styles.get(id) || null,
        createElement: () => ({ id: '', textContent: '' }),
        querySelectorAll: () => []
    };
    const win = {
        location: { pathname: '/shorts/xyz' },
        ytcfg: { data_: { EXPERIMENT_FLAGS: { web_animated_actions: true } } },
        setTimeout: () => 1,
        setInterval: () => 1
    };

    const ctrl = createShortsBoostController({ doc, win });
    assert.equal(ctrl.tick({ enabled: true, pathname: '/shorts/xyz', force: true }), true);
    assert.equal(doc.documentElement.dataset.supratubeShortsBoost, '1');
    assert.ok(styles.has('supratube-shorts-boost-css'));
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.web_animated_actions, false);

    assert.equal(ctrl.tick({ enabled: true, pathname: '/watch?v=abc' }), false);
    assert.equal(doc.documentElement.dataset.supratubeShortsBoost, undefined);

    assert.equal(ctrl.tick({ enabled: false, pathname: '/shorts/xyz' }), false);
    assert.equal(doc.documentElement.dataset.supratubeShortsBoost, undefined);
    ctrl.destroy();
});

test('installShortsCpuTamer supports Watch boost when isWatchEnabled is true and stops when toggled off', () => {
    const scheduled = [];
    let rafQueue = [];
    let nextId = 1;
    let timeupdateCb = null;
    const doc = {
        hidden: false,
        addEventListener(type, fn) { if (type === 'timeupdate') timeupdateCb = fn; }
    };
    let watchOn = true;
    const win = {
        location: { pathname: '/watch' },
        setTimeout(fn, ms) {
            const id = nextId++;
            scheduled.push({ id, fn, ms });
            return id;
        },
        setInterval(fn, ms) {
            const id = nextId++;
            scheduled.push({ id, fn, ms });
            return id;
        },
        clearTimeout() {},
        clearInterval() {},
        requestAnimationFrame(fn) {
            rafQueue.push(fn);
            return rafQueue.length;
        }
    };

    assert.equal(installShortsCpuTamer({ win, doc, isWatchEnabled: () => watchOn }), true);

    // 17000ms anti-adblock timer stays untouched:
    const fn17 = () => {};
    win.setTimeout(fn17, 17000);
    assert.equal(scheduled[0].fn, fn17);

    // Hidden tab <16ms throttled to 100ms on /watch:
    doc.hidden = true;
    win.setTimeout(() => {}, 4);
    assert.equal(scheduled[1].ms, 100);

    // Active playback on /watch coalesces onto rAF:
    doc.hidden = false;
    timeupdateCb();
    let ran = 0;
    win.setTimeout(() => { ran++; }, 10);
    scheduled[2].fn();
    assert.equal(ran, 0);
    assert.ok(rafQueue.length >= 1);
    rafQueue.shift()();
    assert.equal(ran, 1);

    // When toggled off, passes through directly:
    watchOn = false;
    const directFn = () => {};
    win.setTimeout(directFn, 5);
    assert.equal(scheduled[scheduled.length - 1].fn, directFn);
});

test('installResourceLockRelease neutralizes navigator.locks and closes idle indexedDB connections', async () => {
    let closeCount = 0;
    const timeouts = [];
    const fakeDb = { close() { closeCount++; } };
    const win = {
        navigator: {
            locks: {
                query: () => Promise.resolve({ held: [{ name: 'yt' }], pending: [] }),
                request: () => Promise.resolve('locked')
            }
        },
        indexedDB: {
            open() {
                const listeners = {};
                return {
                    result: fakeDb,
                    addEventListener(type, fn) {
                        listeners[type] = fn;
                        if (type === 'success') fn({ target: { result: fakeDb } });
                    }
                };
            }
        },
        setTimeout(fn, ms) {
            timeouts.push({ fn, ms });
            return timeouts.length;
        },
        clearTimeout() {}
    };

    assert.equal(installResourceLockRelease(win), true);
    assert.equal(installResourceLockRelease(win), false); // idempotent
    const q = await win.navigator.locks.query();
    assert.deepEqual(q, { held: [], pending: [] });

    win.indexedDB.open('yt-idb-test', 1);
    assert.equal(timeouts.length, 1);
    assert.equal(timeouts[0].ms, 18000);
    assert.equal(closeCount, 0);
    timeouts[0].fn();
    assert.equal(closeCount, 1);
});

test('reclaimWatchMedia prioritizes cued thumbnail and pauses only stray preview videos', () => {
    const attrs = {};
    const thumb = {
        getAttribute: k => attrs[k],
        setAttribute(k, v) { attrs[k] = v; }
    };
    const strayVideo = {
        paused: false,
        pauseCalls: 0,
        closest: () => null,
        pause() { this.paused = true; this.pauseCalls++; }
    };
    const mainVideo = {
        paused: false,
        pauseCalls: 0,
        closest: sel => (sel === '#movie_player' ? {} : null),
        pause() { this.paused = true; this.pauseCalls++; }
    };
    const doc = {
        querySelector: sel => (sel === '.ytp-cued-thumbnail-overlay-image' ? thumb : null),
        querySelectorAll: sel => (sel.includes('ytd-channel-video-player-renderer') ? [strayVideo, mainVideo] : [])
    };

    const res = reclaimWatchMedia(doc);
    assert.equal(res.lcpTagged, true);
    assert.equal(attrs.fetchpriority, 'high');
    assert.equal(attrs.loading, 'eager');
    assert.equal(res.paused, 1);
    assert.equal(strayVideo.pauseCalls, 1);
    assert.equal(mainVideo.pauseCalls, 0);
});

test('createWatchBoostController activates on /watch, injects scoped CSS, disables flags, and cleans up on /shorts/ or disable', () => {
    const styles = new Map();
    const doc = {
        documentElement: { dataset: {}, appendChild(el) { styles.set(el.id, el); } },
        head: { appendChild(el) { styles.set(el.id, el); } },
        getElementById: id => styles.get(id) || null,
        createElement: () => ({ id: '', textContent: '' }),
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const win = {
        location: { pathname: '/watch' },
        ytcfg: { data_: { EXPERIMENT_FLAGS: { kevlar_watch_cinematics: true } } },
        setTimeout: () => 1,
        setInterval: () => 1
    };

    const ctrl = createWatchBoostController({ doc, win });
    assert.equal(ctrl.tick({ enabled: true, pathname: '/watch?v=abc', force: true }), true);
    assert.equal(doc.documentElement.dataset.supratubeWatchBoost, '1');
    assert.ok(styles.has('supratube-watch-boost-css'));
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.kevlar_watch_cinematics, false);

    assert.equal(ctrl.tick({ enabled: true, pathname: '/shorts/xyz' }), false);
    assert.equal(doc.documentElement.dataset.supratubeWatchBoost, undefined);

    assert.equal(ctrl.tick({ enabled: false, pathname: '/watch' }), false);
    assert.equal(doc.documentElement.dataset.supratubeWatchBoost, undefined);
    ctrl.destroy();
});

test('installShortsFastCodec drops av01 only on /shorts/ while allowing avc1, vp9, and /watch av01', () => {
    class FakeMedia {
        canPlayType(type) {
            return type ? 'probably' : '';
        }
    }
    const win = {
        location: { pathname: '/shorts/fast123' },
        MediaSource: { isTypeSupported: () => true },
        HTMLMediaElement: FakeMedia
    };
    let enabled = true;
    assert.equal(installShortsFastCodec({ win, isEnabled: () => enabled }), true);
    assert.equal(installShortsFastCodec({ win, isEnabled: () => enabled }), false); // idempotent

    const m = new FakeMedia();
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="avc1.640028"'), true);
    assert.equal(win.MediaSource.isTypeSupported('video/webm; codecs="vp9"'), true);
    assert.equal(m.canPlayType('video/mp4; codecs="av01.0.05M.08"'), '');
    assert.equal(m.canPlayType('video/mp4; codecs="avc1.640028"'), 'probably');

    win.location.pathname = '/watch';
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
    assert.equal(m.canPlayType('video/mp4; codecs="av01.0.05M.08"'), 'probably');

    win.location.pathname = '/shorts/fast123';
    enabled = false;
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
});

test('reclaimOffscreenShorts defaults to maxDistance=1 and evicts src on distant stray videos', () => {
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
        querySelectorAll: sel => (sel === 'ytd-reel-video-renderer' ? reels.map(r => r.el) : [])
    };

    const stats = reclaimOffscreenShorts(doc);
    assert.equal(stats.hidden, 4); // indices 2,3,4,5 (dist > 1)
    assert.equal(stats.evicted, 3); // indices 3,4,5 (dist > 2)
    assert.equal(reels[0].vid.removedSrc, false);
    assert.equal(reels[1].el.style.visibility, '');
    assert.equal(reels[2].el.style.visibility, 'hidden');
    assert.equal(reels[2].vid.removedSrc, false);
    assert.equal(reels[3].vid.removedSrc, true);
    assert.equal(reels[3].vid.loadCalls, 1);
    assert.equal(img.decoding, 'async');
    assert.equal(img.loading, 'lazy');
});

test('installShortsFastCodec drops av01 platform-wide when isPlatformEnabled is true and stops when toggled off', () => {
    const win = {
        location: { pathname: '/' },
        MediaSource: { isTypeSupported: () => true }
    };
    let platOn = true;
    assert.equal(installShortsFastCodec({ win, isPlatformEnabled: () => platOn }), true);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="avc1.640028"'), true);
    platOn = false;
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
});

test('installServiceWorkerNeutralizer unregisters /sw.js, keeps other SWs, and rejects new /sw.js registrations', async () => {
    let ytUnreg = 0;
    let otherUnreg = 0;
    const win = {
        navigator: {
            serviceWorker: {
                register: async url => ({ url }),
                getRegistrations: async () => [
                    { active: { scriptURL: 'https://www.youtube.com/sw.js' }, unregister: async () => { ytUnreg++; } },
                    { active: { scriptURL: 'https://www.youtube.com/other-worker.js' }, unregister: async () => { otherUnreg++; } }
                ]
            }
        }
    };

    assert.equal(installServiceWorkerNeutralizer(win), true);
    assert.equal(installServiceWorkerNeutralizer(win), false); // idempotent
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(ytUnreg, 1);
    assert.equal(otherUnreg, 0);

    await assert.rejects(() => win.navigator.serviceWorker.register('https://www.youtube.com/sw.js'), TypeError);
    const kept = await win.navigator.serviceWorker.register('https://www.youtube.com/other-worker.js');
    assert.equal(kept.url, 'https://www.youtube.com/other-worker.js');
});

test('createPlatformLiteController sets dataset, injects platform-lite CSS, neutralizes /sw.js, drops av01, and cleans up', () => {
    const styles = new Map();
    const doc = {
        documentElement: { dataset: {}, appendChild(el) { styles.set(el.id, el); } },
        head: { appendChild(el) { styles.set(el.id, el); } },
        getElementById: id => styles.get(id) || null,
        createElement: () => ({ id: '', textContent: '' })
    };
    const win = {
        location: { pathname: '/' },
        ytcfg: { data_: { EXPERIMENT_FLAGS: { kevlar_refresh_on_theme_change: true } } },
        MediaSource: { isTypeSupported: () => true },
        navigator: { serviceWorker: { register: async () => ({}), getRegistrations: async () => [] } },
        setTimeout: () => 1,
        setInterval: () => 1
    };

    const ctrl = createPlatformLiteController({ doc, win });
    assert.equal(ctrl.tick({ enabled: true }), true);
    assert.equal(doc.documentElement.dataset.supratubePlatformLite, '1');
    assert.ok(styles.has('supratube-platform-lite-css'));
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.kevlar_refresh_on_theme_change, false);
    assert.equal(win.__supratubeSwNeutralized, true);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), false);

    assert.equal(ctrl.tick({ enabled: false }), false);
    assert.equal(doc.documentElement.dataset.supratubePlatformLite, undefined);
    assert.equal(win.MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'), true);
    ctrl.destroy();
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

    // Enabled: telemetry blocked, core preserved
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
    assert.equal(calls.xhrOpen[1].url, 'https://www.youtube.com/api/timedtext?v=1&lang=es');
    assert.equal(calls.xhrSend[0], 'ok');

    // Disabled: telemetry passes through untouched
    telOn = false;
    win.navigator.sendBeacon('https://www.youtube.com/api/stats/qoe?cpn=2', 'y');
    assert.equal(calls.beacon.length, 2);
    await win.fetch('https://www.youtube.com/youtubei/v1/log_event?key=2');
    assert.equal(calls.fetch.length, 2);
});

test('installComputedStyleCache caches live 1-arg Element lookups, skips pseudo-elements, and respects toggle', () => {
    class FakeElement {}
    let nativeCalls = 0;
    const styleObj = { display: 'block' };
    let enabled = true;
    const win = {
        Element: FakeElement,
        getComputedStyle: (el, pseudo) => {
            nativeCalls++;
            return pseudo ? { content: '""' } : styleObj;
        }
    };

    assert.equal(installComputedStyleCache({ win, isEnabled: () => enabled }), true);
    assert.equal(installComputedStyleCache({ win, isEnabled: () => enabled }), false);

    const el = new FakeElement();
    assert.equal(win.getComputedStyle(el), styleObj);
    assert.equal(win.getComputedStyle(el), styleObj);
    assert.equal(nativeCalls, 1);

    assert.deepEqual(win.getComputedStyle(el, '::before'), { content: '""' });
    assert.equal(nativeCalls, 2);

    enabled = false;
    assert.equal(win.getComputedStyle(el), styleObj);
    assert.equal(nativeCalls, 3);
});

test('installStartupIdleDeferrer defers requestIdleCallback until DOMContentLoaded and runs immediately once complete', () => {
    const domListeners = {};
    const doc = {
        readyState: 'loading',
        addEventListener(type, fn) { domListeners[type] = fn; }
    };
    const ran = [];
    const win = {
        requestIdleCallback(cb) { ran.push(cb); return ran.length; },
        setTimeout: () => 99,
        clearTimeout() {}
    };

    assert.equal(installStartupIdleDeferrer({ win, doc, isEnabled: () => true }), true);
    assert.equal(installStartupIdleDeferrer({ win, doc, isEnabled: () => true }), false);

    const cb1 = () => {};
    win.requestIdleCallback(cb1);
    assert.equal(ran.length, 0);

    doc.readyState = 'interactive';
    domListeners.DOMContentLoaded();
    assert.equal(ran.length, 1);
    assert.equal(ran[0], cb1);

    doc.readyState = 'complete';
    const cb2 = () => {};
    win.requestIdleCallback(cb2);
    assert.equal(ran.length, 2);
    assert.equal(ran[1], cb2);
});

test('reclaimPlatformMedia tags feed/sidebar/comments images lazy+async while skipping player thumbnails', () => {
    const feedImg = { decoding: '', loading: '', closest: () => null, classList: { contains: () => false } };
    const playerImg = { decoding: '', loading: '', closest: sel => (sel.includes('#movie_player') ? {} : null), classList: { contains: () => false } };
    const heroImg = { decoding: '', loading: '', closest: () => null, classList: { contains: cls => cls === 'ytp-cued-thumbnail-overlay-image' } };
    const doc = {
        querySelectorAll: () => [feedImg, playerImg, heroImg]
    };

    const stats = reclaimPlatformMedia(doc);
    assert.equal(stats.tagged, 1);
    assert.equal(feedImg.decoding, 'async');
    assert.equal(feedImg.loading, 'lazy');
    assert.equal(playerImg.loading, '');
    assert.equal(heroImg.loading, '');
});

test('installShortsCpuTamer deduplicates repeated timer runs inside the same rAF frameTick', () => {
    const scheduled = [];
    const rafQueue = [];
    let nextId = 1;
    let timeupdateCb = null;
    const doc = {
        hidden: false,
        addEventListener(type, fn) { if (type === 'timeupdate') timeupdateCb = fn; }
    };
    const win = {
        location: { pathname: '/shorts/dedup1' },
        setTimeout(fn, ms) { const id = nextId++; scheduled.push({ id, fn, ms }); return id; },
        setInterval(fn, ms) { const id = nextId++; scheduled.push({ id, fn, ms }); return id; },
        clearTimeout() {},
        clearInterval() {},
        requestAnimationFrame(fn) { rafQueue.push(fn); return rafQueue.length; }
    };

    installShortsCpuTamer({ win, doc, isEnabled: () => true });
    timeupdateCb();
    let count = 0;
    win.setInterval(() => { count++; }, 10);
    // Simulate same interval firing twice before rAF flushes:
    scheduled[0].fn();
    scheduled[0].fn();
    assert.equal(count, 0);
    assert.equal(rafQueue.length, 1);
    rafQueue.shift()();
    assert.equal(count, 1);
});

test('createPlatformLiteController installs telemetry silencer, computedStyle cache, idle deferrer, preconnect, and safe EXPERIMENT_FLAGS', () => {
    const styles = new Map();
    const headNodes = [];
    const doc = {
        readyState: 'complete',
        documentElement: { dataset: {}, appendChild(el) { styles.set(el.id, el); } },
        head: { appendChild(el) { headNodes.push(el); if (el.id) styles.set(el.id, el); } },
        getElementById: id => styles.get(id) || null,
        querySelector: () => null,
        createElement: tag => ({ tagName: String(tag || '').toUpperCase(), id: '', textContent: '', setAttribute() {} }),
        querySelectorAll: () => []
    };
    const win = {
        location: { pathname: '/' },
        ytcfg: { data_: { EXPERIMENT_FLAGS: {} } },
        MediaSource: { isTypeSupported: () => true },
        navigator: {
            serviceWorker: { register: async () => ({}), getRegistrations: async () => [] },
            sendBeacon: () => true
        },
        fetch: async () => ({ ok: true, status: 200 }),
        getComputedStyle: () => ({}),
        requestIdleCallback: cb => { cb(); return 1; },
        setTimeout: () => 1,
        setInterval: () => 1,
        clearTimeout() {},
        clearInterval() {}
    };

    const ctrl = createPlatformLiteController({ doc, win });
    assert.equal(ctrl.tick({ enabled: true, force: true }), true);
    assert.equal(win.__supratubeTelemetrySilencer, true);
    assert.equal(win.__supratubeComputedStyleCache, true);
    assert.equal(win.__supratubeIdleDefer, true);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.web_ensure_monotonic_history_timestamps, true);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.kevlar_tuner_should_reuse_components, undefined);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.kevlar_should_maintain_stable_list, undefined);
    assert.equal(win.ytcfg.data_.EXPERIMENT_FLAGS.live_chat_web_debounce_context_menu_requests, false);
    assert.equal(headNodes.filter(n => n.rel === 'preconnect').length, 2);
    ctrl.destroy();
});

test('installResourceLockRelease executes navigator.locks.request callback without deadlocking SPA navigation', async () => {
    const win = {
        navigator: {
            locks: {
                query: () => Promise.resolve({ held: [{ name: 'yt' }], pending: [] }),
                request: () => new Promise(() => {})
            }
        }
    };
    assert.equal(installResourceLockRelease(win), true);
    const out1 = await win.navigator.locks.request('yt-watch', async lock => `ok:${lock.name}:${lock.mode}`);
    assert.equal(out1, 'ok:yt-watch:exclusive');
    const out2 = await win.navigator.locks.request('yt-db', { mode: 'shared' }, lock => lock.mode);
    assert.equal(out2, 'shared');
});

test('installPolymerMemoryFix protects detached Watch SPA shell tags from returning false', () => {
    class FakeEl {}
    const fakeWin = { Element: FakeEl };
    installPolymerMemoryFix(fakeWin);

    for (const tag of ['YTD-WATCH-FLEXY', 'YTD-PLAYER', 'YTD-PAGE-MANAGER', 'YTD-APP']) {
        const node = Object.assign(new FakeEl(), {
            nodeName: tag,
            isConnected: false,
            classList: { length: 0, contains: () => false }
        });
        node.usePatchedLifecycles = 1;
        assert.equal(node.usePatchedLifecycles, 1, `${tag} must keep usePatchedLifecycles truthy`);
    }
});

test('installShortsCpuTamer pauses throttling during SPA nav grace window and forwards clearInterval', () => {
    const listeners = {};
    const scheduled = [];
    const cleared = [];
    let nextId = 1;
    const doc = { hidden: false, addEventListener() {} };
    const win = {
        location: { pathname: '/watch' },
        addEventListener(type, fn) { listeners[type] = fn; },
        setTimeout(fn, ms) { const id = nextId++; scheduled.push({ id, fn, ms }); return id; },
        setInterval(fn, ms) { const id = nextId++; scheduled.push({ id, fn, ms }); return id; },
        clearTimeout(id) { cleared.push(id); },
        clearInterval(id) { cleared.push(id); },
        requestAnimationFrame: () => 1
    };

    installShortsCpuTamer({ win, doc, isWatchEnabled: () => true });
    listeners['yt-navigate-start']();
    const directFn = () => {};
    const id = win.setInterval(directFn, 20);
    assert.equal(scheduled[scheduled.length - 1].fn, directFn);
    win.clearInterval(id);
    assert.ok(cleared.includes(id));
});

test('ensureWatchPlayerReady kicks loadVideoById on stale/unstarted player and triggers once-per-video reload only when blank', () => {
    const timers = [];
    const store = new Map();
    const kicked = [];
    let reloaded = 0;

    // Case A: player exists with empty video -> kicks loadVideoById
    const emptyPlayer = {
        isConnected: true,
        clientHeight: 540,
        getVideoData: () => ({ video_id: 'oldHome0001' }),
        querySelector: sel => (sel === 'video' ? { readyState: 0, currentTime: 0, currentSrc: '', src: '' } : null),
        loadVideoById: id => kicked.push(id)
    };
    const docA = {
        hidden: false,
        querySelector: sel => (sel === 'ytd-watch-flexy:not([hidden]) #movie_player' ? emptyPlayer : null),
        getElementById: () => emptyPlayer
    };
    const winA = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=rtSAPTdvCRY', replace: () => { reloaded++; } },
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout() {},
        sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
    };
    ensureWatchPlayerReady({ doc: docA, win: winA, videoId: 'rtSAPTdvCRY' });
    timers.find(t => t.ms === 650).fn();
    assert.deepEqual(kicked, ['rtSAPTdvCRY']);
    assert.equal(reloaded, 0);

    // Case B: player completely missing while title/sidebar rendered -> reloads once per video
    timers.length = 0;
    const docB = {
        hidden: false,
        querySelector: sel => (sel.includes('h1') ? {} : null),
        getElementById: () => null
    };
    const winB = {
        location: { pathname: '/watch', href: 'https://www.youtube.com/watch?v=rtSAPTdvCRY', replace: () => { reloaded++; } },
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout() {},
        sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
    };
    ensureWatchPlayerReady({ doc: docB, win: winB, videoId: 'rtSAPTdvCRY' });
    timers.find(t => t.ms === 3400).fn();
    assert.equal(reloaded, 1);
    // Running again must NOT reload-loop the same videoId
    timers.find(t => t.ms === 3400).fn();
    assert.equal(reloaded, 1);

    // Verify injectFastPreconnect is idempotent
    const links = [];
    const docC = {
        head: { appendChild: el => links.push(el) },
        querySelector: sel => links.find(l => sel.includes(l.href)) || null,
        createElement: () => ({ rel: '', href: '', crossOrigin: '', setAttribute() {} })
    };
    assert.equal(injectFastPreconnect(docC), 2);
    assert.equal(injectFastPreconnect(docC), 0);
});

test('installPolymerMemoryFix returns undefined for untouched nodes and preserves detached non-leak SPA elements', () => {
    class FakeEl {}
    const fakeWin = { Element: FakeEl };
    installPolymerMemoryFix(fakeWin);

    const untouched = Object.assign(new FakeEl(), {
        nodeName: 'DIV',
        isConnected: true,
        classList: { length: 0, contains: () => false }
    });
    assert.equal(untouched.usePatchedLifecycles, undefined);

    for (const tag of ['YTD-MINIPLAYER', 'YT-PLAYER-OVERLAY-MANAGER', 'DIV']) {
        const node = Object.assign(new FakeEl(), {
            nodeName: tag,
            isConnected: false,
            classList: { length: 0, contains: () => false }
        });
        node.usePatchedLifecycles = 1;
        assert.equal(node.usePatchedLifecycles, 1, `${tag} must keep usePatchedLifecycles truthy`);
    }
});

test('installResourceLockRelease skips closing protected YouTube IDB handles while closing generic ones', () => {
    let closedMeta = 0;
    let closedPlayer = 0;
    let closedGeneric = 0;
    const timeouts = [];
    const makeReq = db => ({
        result: db,
        addEventListener(type, fn) {
            if (type === 'success') fn({ target: { result: db } });
        }
    });
    const win = {
        indexedDB: {
            open(name) {
                if (name === 'YtIdbMeta') return makeReq({ close() { closedMeta++; } });
                if (name === 'yt-player-cache') return makeReq({ close() { closedPlayer++; } });
                return makeReq({ close() { closedGeneric++; } });
            }
        },
        setTimeout(fn, ms) { timeouts.push({ fn, ms }); return timeouts.length; },
        clearTimeout() {}
    };

    assert.equal(installResourceLockRelease(win), true);
    win.indexedDB.open('YtIdbMeta', 1);
    win.indexedDB.open('yt-player-cache', 1);
    assert.equal(timeouts.length, 0);

    win.indexedDB.open('yt-idb-test', 1);
    assert.equal(timeouts.length, 1);
    timeouts[0].fn();
    assert.equal(closedMeta, 0);
    assert.equal(closedPlayer, 0);
    assert.equal(closedGeneric, 1);
});

test('installComputedStyleCache skips caching detached elements during SPA navigation', () => {
    class FakeElement {}
    let calls = 0;
    const win = {
        Element: FakeElement,
        getComputedStyle: () => ({ id: ++calls })
    };
    installComputedStyleCache({ win, isEnabled: () => true });

    const detached = Object.assign(new FakeElement(), { isConnected: false });
    assert.equal(win.getComputedStyle(detached).id, 1);
    assert.equal(win.getComputedStyle(detached).id, 2);

    const connected = Object.assign(new FakeElement(), { isConnected: true });
    assert.equal(win.getComputedStyle(connected).id, 3);
    assert.equal(win.getComputedStyle(connected).id, 3);
});

test('installShortsCpuTamer resets lastTimeupdateAt on yt-navigate-start and opens grace window on /watch link click', () => {
    const winListeners = {};
    const docListeners = {};
    const scheduled = [];
    let nextId = 1;
    const doc = {
        hidden: false,
        addEventListener(type, fn) { docListeners[type] = fn; }
    };
    const win = {
        location: { pathname: '/watch' },
        addEventListener(type, fn) { winListeners[type] = fn; },
        setTimeout(fn, ms) { const id = nextId++; scheduled.push({ id, fn, ms }); return id; },
        setInterval(fn, ms) { const id = nextId++; scheduled.push({ id, fn, ms }); return id; },
        clearTimeout() {},
        clearInterval() {},
        requestAnimationFrame: () => 1
    };

    installShortsCpuTamer({ win, doc, isWatchEnabled: () => true });
    docListeners.timeupdate();
    docListeners.click({ target: { closest: sel => (sel.includes('/watch') ? {} : null) } });
    const directFn = () => {};
    win.setTimeout(directFn, 10);
    assert.equal(scheduled[scheduled.length - 1].fn, directFn);

    winListeners['yt-navigate-start']();
    const directFn2 = () => {};
    win.setInterval(directFn2, 10);
    assert.equal(scheduled[scheduled.length - 1].fn, directFn2);
});

test('ensureWatchPlayerReady detects black empty #movie_player, avoids duplicate timer reset, and skips cued/error states', () => {
    const timers = [];
    const store = new Map();
    const kicked = [];
    let reloaded = 0;

    // Case 1: black #movie_player with clientHeight > 0 but empty video and no controls -> kicks at 650ms & reloads once at 3400ms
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

    // Case 3: cued thumbnail with controls in unstarted-mode cancels cleanly without kick/reload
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

    // Case 4: error UI cancels cleanly without kick/reload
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
