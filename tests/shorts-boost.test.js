import test from 'node:test';
import assert from 'node:assert/strict';
import {
    SHORTS_PERF_FLAGS,
    applyShortsExperimentFlags,
    installPolymerMemoryFix,
    installShortsCpuTamer,
    reclaimOffscreenShorts,
    restoreReclaimedShorts,
    createShortsBoostController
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
