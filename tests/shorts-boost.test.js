import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveYtOptimizerEnabled,
    ensureWatchPlayerReady,
    ensureShortsVideoPlaying,
    createYouTubeOptimizerController
} from '../modules/shorts-boost.js';

test('shorts-boost optimizer module is neutralized and never mutates globals or DOM', () => {
    assert.equal(resolveYtOptimizerEnabled({ enabled: true, ytOptimizer: true }), false);
    assert.equal(resolveYtOptimizerEnabled(undefined), false);

    const flags = { web_animated_actions: true };
    const isType = () => true;
    const beacon = () => true;
    const fetchFn = async () => ({ ok: true });
    const headNodes = [];
    const win = {
        location: { pathname: '/shorts/abc12345678' },
        ytcfg: { data_: { EXPERIMENT_FLAGS: flags } },
        MediaSource: { isTypeSupported: isType },
        navigator: { sendBeacon: beacon },
        fetch: fetchFn
    };
    const doc = {
        documentElement: { dataset: {} },
        head: { appendChild: el => headNodes.push(el) }
    };

    const ctrl = createYouTubeOptimizerController({ doc, win });
    assert.equal(ctrl.tick({ enabled: true, pathname: '/shorts/abc12345678', force: true }), false);
    ctrl.destroy();

    const cancelWatch = ensureWatchPlayerReady({ doc, win, videoId: 'abc12345678' });
    const cancelShorts = ensureShortsVideoPlaying({ doc, win, videoId: 'abc12345678' });
    assert.equal(typeof cancelWatch, 'function');
    assert.equal(typeof cancelShorts, 'function');
    cancelWatch();
    cancelShorts();

    assert.equal(doc.documentElement.dataset.supratubeYtOpt, undefined);
    assert.equal(headNodes.length, 0);
    assert.equal(flags.web_animated_actions, true);
    assert.equal(win.MediaSource.isTypeSupported, isType);
    assert.equal(win.navigator.sendBeacon, beacon);
    assert.equal(win.fetch, fetchFn);
});
