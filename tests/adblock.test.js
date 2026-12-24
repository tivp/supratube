import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveAdBlockEnabled,
    getAntiAdblockRotator,
    installLayer0AdPrune,
    syncAdStylesState,
    injectAdStyles,
    isAdPlaying,
    dismissEnforcement,
    trySkipAd
} from '../modules/adblock.js';

test('adblock module is neutralized and never patches globals or injects CSS', () => {
    assert.equal(resolveAdBlockEnabled({ enabled: true, adSkip: true }), false);
    assert.equal(resolveAdBlockEnabled({ adSkip: true }), false);
    assert.equal(dismissEnforcement(), false);
    assert.equal(trySkipAd({ enabled: true }), false);

    const rot = getAntiAdblockRotator();
    assert.equal(rot.state, 'none');
    assert.equal(rot.advanceState(), 'none');

    const origFetch = async () => ({ ok: true });
    const origParse = JSON.parse;
    const origStringify = JSON.stringify;
    const appended = [];
    const fakeWin = {
        fetch: origFetch,
        JSON: { parse: origParse, stringify: origStringify },
        Promise: { prototype: { then: Promise.prototype.then } },
        TextEncoder: { prototype: { encode: TextEncoder.prototype.encode } }
    };
    const fakeDoc = {
        documentElement: { dataset: {} },
        head: { appendChild: el => appended.push(el) }
    };

    installLayer0AdPrune(fakeWin);
    injectAdStyles(fakeDoc, true);
    syncAdStylesState(fakeDoc, true);

    assert.equal(fakeWin.fetch, origFetch);
    assert.equal(fakeWin.JSON.parse, origParse);
    assert.equal(fakeWin.JSON.stringify, origStringify);
    assert.equal(fakeWin.Promise.prototype.then, Promise.prototype.then);
    assert.equal(fakeWin.TextEncoder.prototype.encode, TextEncoder.prototype.encode);
    assert.equal(appended.length, 0);
    assert.equal(fakeDoc.documentElement.dataset.supratubeAdblock, undefined);
});

test('isAdPlaying detects ad state read-only without mutating the player', () => {
    assert.equal(isAdPlaying(null), false);
    assert.equal(isAdPlaying({ classList: { contains: c => c === 'ad-showing' } }), true);
    assert.equal(isAdPlaying({ classList: { contains: c => c === 'ad-interrupting' } }), true);
    assert.equal(isAdPlaying({ classList: { contains: () => false }, querySelector: s => (s === '.ytp-ad-countdown' ? {} : null) }), true);
    assert.equal(isAdPlaying({ classList: { contains: () => false }, querySelector: () => null }), false);
});
