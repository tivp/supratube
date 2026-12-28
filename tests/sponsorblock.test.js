import test from 'node:test';
import assert from 'node:assert/strict';
import {
    parseSponsorSegments,
    computeSegmentLayout,
    findSegmentToActOn,
    tickSponsorBlock,
    parseDearrowBranding,
    buildDearrowThumbnailUrl,
    extractVideoIdFromThumbnail,
    createDearrowController
} from '../modules/sponsorblock.js';

test('parseSponsorSegments filters by videoId and sorts segments by start time', () => {
    const raw = JSON.stringify([
        { videoID: 'other', segments: [{ segment: [1, 5], category: 'sponsor', UUID: 'u0' }] },
        {
            videoID: 'vid1',
            segments: [
                { segment: [40, 55], category: 'selfpromo', actionType: 'skip', UUID: 'u2' },
                { segment: [10, 22], category: 'sponsor', actionType: 'skip', UUID: 'u1' }
            ]
        }
    ]);
    const parsed = parseSponsorSegments(raw, 'vid1');
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].uuid, 'u1');
    assert.equal(parsed[0].start, 10);
    assert.equal(parsed[0].end, 22);
    assert.equal(parsed[1].uuid, 'u2');
});

test('computeSegmentLayout computes clamped percentage left, width, and green color', () => {
    const layout = computeSegmentLayout({ start: 25, end: 50, cat: 'sponsor' }, 100);
    assert.equal(layout.leftPct, 25);
    assert.equal(layout.widthPct, 25);
    assert.equal(layout.color, '#00d400');

    const clamped = computeSegmentLayout({ start: 90, end: 130, cat: 'selfpromo' }, 100);
    assert.equal(clamped.leftPct, 90);
    assert.equal(clamped.widthPct, 10);
    assert.equal(clamped.color, '#22c55e');
});

test('findSegmentToActOn skips once per entry and resets lastSkippedUuid once outside segment', () => {
    const segs = [{ start: 10, end: 20, cat: 'sponsor', actionType: 'skip', uuid: 's1' }];
    const state = { lastSkippedUuid: null, mutedSegUuid: null, prevVolume: 1 };

    const hit1 = findSegmentToActOn(segs, 10.2, state);
    assert.equal(hit1.uuid, 's1');

    state.lastSkippedUuid = 's1';
    assert.equal(findSegmentToActOn(segs, 15, state), null);

    assert.equal(findSegmentToActOn(segs, 5, state), null);
    assert.equal(state.lastSkippedUuid, null);
    assert.equal(findSegmentToActOn(segs, 10.5, state).uuid, 's1');
});

test('tickSponsorBlock seeks video past skip segment and mutes/unmutes mute segment', () => {
    const segs = [
        { start: 10, end: 25, cat: 'sponsor', actionType: 'skip', uuid: 's1' },
        { start: 30, end: 35, cat: 'music_offtopic', actionType: 'mute', uuid: 'm1' }
    ];
    const state = { lastSkippedUuid: null, mutedSegUuid: null, prevVolume: 0.8 };
    const video = { paused: false, currentTime: 11, muted: false, volume: 0.8 };

    tickSponsorBlock({ video, segments: segs, state, enabled: true });
    assert.equal(video.currentTime, 25);
    assert.equal(state.lastSkippedUuid, 's1');

    video.currentTime = 31;
    tickSponsorBlock({ video, segments: segs, state, enabled: true });
    assert.equal(video.muted, true);
    assert.equal(state.mutedSegUuid, 'm1');

    video.currentTime = 36;
    tickSponsorBlock({ video, segments: segs, state, enabled: true });
    assert.equal(video.muted, false);
    assert.equal(state.mutedSegUuid, null);
});

test('parseSponsorSegments merges overlapping skip segments and ignores unknown categories', () => {
    const raw = JSON.stringify([
        {
            videoID: 'vid2',
            segments: [
                { segment: [10, 20], category: 'sponsor', actionType: 'skip', UUID: 's1' },
                { segment: [18, 28], category: 'sponsor', actionType: 'skip', UUID: 's2' },
                { segment: [40, 50], category: 'unknown_cat', actionType: 'skip', UUID: 's3' },
                { segment: [60, 70], category: 'outro', actionType: 'skip', UUID: 's4' },
                { segment: [20, 25], category: 'music_offtopic', actionType: 'mute', UUID: 'm1' }
            ]
        }
    ]);
    const parsed = parseSponsorSegments(raw, 'vid2');
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].start, 10);
    assert.equal(parsed[0].end, 28);
    assert.equal(parsed[1].uuid, 'm1');
    assert.equal(parsed[2].uuid, 's4');
});

test('findSegmentToActOn enforces 0.5s end margin and tickSponsorBlock clamps outro near video duration and unmutes when disabled', () => {
    const segs = [
        { start: 10, end: 20, cat: 'sponsor', actionType: 'skip', uuid: 's1' },
        { start: 90, end: 105, cat: 'outro', actionType: 'skip', uuid: 's2' },
        { start: 30, end: 40, cat: 'music_offtopic', actionType: 'mute', uuid: 'm1' }
    ];
    const state = { lastSkippedUuid: null, mutedSegUuid: null, prevVolume: 0.7 };
    assert.equal(findSegmentToActOn(segs, 19.6, state), null);
    assert.equal(findSegmentToActOn(segs, 19.4, state).uuid, 's1');

    const video = { paused: false, duration: 100, currentTime: 91, muted: false, volume: 0.7 };
    tickSponsorBlock({ video, segments: segs, state, enabled: true });
    assert.equal(video.currentTime, 99.85);
    assert.equal(state.lastSkippedUuid, 's2');

    video.currentTime = 32;
    tickSponsorBlock({ video, segments: segs, state, enabled: true });
    assert.equal(video.muted, true);
    assert.equal(state.mutedSegUuid, 'm1');

    tickSponsorBlock({ video, segments: segs, state, enabled: false });
    assert.equal(video.muted, false);
    assert.equal(video.volume, 0.7);
    assert.equal(state.mutedSegUuid, null);
});

test('parseDearrowBranding picks non-original locked/non-negative entries and cleans title prefix', () => {
    const id = 'dQw4w9WgXcQ';
    const raw = JSON.stringify({
        other: { titles: [{ title: 'Other', votes: 10, original: false }] },
        [id]: {
            titles: [
                { title: 'Downvoted', votes: -2, locked: false, original: false },
                { title: '> Rick Astley - Never Gonna Give You Up', votes: 0, locked: false, original: false }
            ],
            thumbnails: [
                { timestamp: 12, votes: 5, original: true },
                { timestamp: 42.5, votes: 1, locked: false, original: false }
            ]
        }
    });
    const branding = parseDearrowBranding(raw, id);
    assert.equal(branding.title, 'Rick Astley - Never Gonna Give You Up');
    assert.equal(branding.thumbnailTime, 42.5);
    assert.equal(
        buildDearrowThumbnailUrl(id, 42.5),
        'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=dQw4w9WgXcQ&time=42.5'
    );
});

test('extractVideoIdFromThumbnail handles links, img fallback, and ignores player/avatars', () => {
    const imgFromLink = {
        dataset: {},
        src: 'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
        getAttribute: k => (k === 'src' ? 'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg' : null),
        closest: sel => (sel === 'a[href]' ? { getAttribute: () => '/watch?v=dQw4w9WgXcQ&list=PL1' } : null)
    };
    assert.equal(extractVideoIdFromThumbnail(imgFromLink), 'dQw4w9WgXcQ');

    const imgFromSrc = {
        dataset: {},
        src: 'https://i.ytimg.com/vi_webp/abc123DEF45/mqdefault.webp',
        getAttribute: k => (k === 'src' ? 'https://i.ytimg.com/vi_webp/abc123DEF45/mqdefault.webp' : null),
        closest: () => null
    };
    assert.equal(extractVideoIdFromThumbnail(imgFromSrc), 'abc123DEF45');

    const avatarImg = {
        dataset: {},
        src: 'https://yt3.ggpht.com/avatar',
        getAttribute: k => (k === 'src' ? 'https://yt3.ggpht.com/avatar' : null),
        closest: () => null
    };
    assert.equal(extractVideoIdFromThumbnail(avatarImg), '');
});

test('createDearrowController fetches by SHA-256 prefix, swaps img, restores on error, and restores all when disabled', async () => {
    const listeners = new Map();
    const img = {
        dataset: {},
        src: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        addEventListener(ev, fn) { listeners.set(ev, fn); },
        closest: sel => (sel === 'a[href]' ? { getAttribute: () => '/watch?v=dQw4w9WgXcQ' } : null)
    };
    const doc = {
        querySelectorAll: sel => {
            if (sel === 'img[data-st-dearrow-applied="1"]') {
                return img.dataset.stDearrowApplied === '1' ? [img] : [];
            }
            return [img];
        }
    };
    const requestedUrls = [];
    const ctrl = createDearrowController({
        doc,
        win: { setTimeout, clearTimeout },
        requestFn: async url => {
            requestedUrls.push(url);
            return {
                status: 200,
                text: JSON.stringify({
                    dQw4w9WgXcQ: {
                        thumbnails: [{ timestamp: 33.25, votes: 2, locked: false, original: false }]
                    }
                })
            };
        }
    });

    ctrl.tick({ enabled: true });
    await new Promise(r => setTimeout(r, 220));
    assert.equal(requestedUrls.length, 1);
    assert.match(requestedUrls[0], /sponsor\.ajay\.app\/api\/branding\/[0-9a-f]{4}$/);
    assert.equal(img.src, 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=dQw4w9WgXcQ&time=33.25');
    assert.equal(img.dataset.stDearrowApplied, '1');

    // Disabling restores original thumbnail immediately
    ctrl.tick({ enabled: false });
    assert.equal(img.src, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.equal(img.dataset.stDearrowApplied, undefined);

    // Re-enabling hits cache without extra network call, and error event restores original
    ctrl.tick({ enabled: true });
    assert.equal(requestedUrls.length, 1);
    assert.equal(img.src, 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=dQw4w9WgXcQ&time=33.25');
    listeners.get('error')?.();
    assert.equal(img.src, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.equal(img.dataset.stDearrowFailed, '1');
});

test('createDearrowController restores original thumbnails while holding ShiftLeft and reverts on release/blur/hidden', async () => {
    const winListeners = new Map();
    const docListeners = new Map();
    const img = {
        dataset: {},
        src: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        addEventListener() {},
        closest: sel => (sel === 'a[href]' ? { getAttribute: () => '/watch?v=dQw4w9WgXcQ' } : null)
    };
    const doc = {
        hidden: false,
        addEventListener(ev, fn) { docListeners.set(ev, fn); },
        removeEventListener(ev) { docListeners.delete(ev); },
        querySelectorAll: sel => {
            if (sel === 'img[data-st-dearrow-applied="1"]') {
                return img.dataset.stDearrowApplied === '1' ? [img] : [];
            }
            if (sel === 'img[data-st-dearrow-peeking="1"]') {
                return img.dataset.stDearrowPeeking === '1' ? [img] : [];
            }
            return [img];
        }
    };
    const win = {
        setTimeout,
        clearTimeout,
        addEventListener(ev, fn) { winListeners.set(ev, fn); },
        removeEventListener(ev) { winListeners.delete(ev); }
    };
    const ctrl = createDearrowController({
        doc,
        win,
        requestFn: async () => ({
            status: 200,
            text: JSON.stringify({
                dQw4w9WgXcQ: { thumbnails: [{ timestamp: 15, votes: 1, original: false }] }
            })
        })
    });

    ctrl.tick({ enabled: true, shiftPeek: true });
    await new Promise(r => setTimeout(r, 220));
    const daUrl = 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=dQw4w9WgXcQ&time=15';
    assert.equal(img.src, daUrl);

    // ShiftRight and editable inputs must not trigger peek
    winListeners.get('keydown')({ code: 'ShiftRight', repeat: false, target: { tagName: 'BODY' } });
    assert.equal(ctrl.isPeeking(), false);
    winListeners.get('keydown')({ code: 'ShiftLeft', repeat: false, target: { tagName: 'INPUT' } });
    assert.equal(ctrl.isPeeking(), false);

    // Holding ShiftLeft restores originals; releasing restores DeArrow
    winListeners.get('keydown')({ code: 'ShiftLeft', repeat: false, target: { tagName: 'BODY' } });
    assert.equal(ctrl.isPeeking(), true);
    assert.equal(img.src, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    winListeners.get('keyup')({ code: 'ShiftLeft', key: 'Shift' });
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(img.src, daUrl);

    // Window blur exits peek
    winListeners.get('keydown')({ code: 'ShiftLeft', repeat: false, target: { tagName: 'BODY' } });
    assert.equal(ctrl.isPeeking(), true);
    winListeners.get('blur')();
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(img.src, daUrl);

    // visibilitychange (hidden) exits peek
    winListeners.get('keydown')({ code: 'ShiftLeft', repeat: false, target: { tagName: 'BODY' } });
    assert.equal(ctrl.isPeeking(), true);
    doc.hidden = true;
    docListeners.get('visibilitychange')();
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(img.src, daUrl);

    // Turning shiftPeek off disables ShiftLeft peek cleanly
    ctrl.tick({ enabled: true, shiftPeek: false });
    winListeners.get('keydown')({ code: 'ShiftLeft', repeat: false, target: { tagName: 'BODY' } });
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(img.src, daUrl);

    ctrl.destroy();
    assert.equal(winListeners.size, 0);
    assert.equal(docListeners.size, 0);
});

test('createDearrowController mounts instant overlay preserving original img and toggles peek via dataset in one frame', async () => {
    const winListeners = new Map();
    const docListeners = new Map();
    const styles = new Map();
    const hostClasses = new Set();
    let mountedOverlay = null;
    const overlayListeners = new Map();

    const host = {
        classList: {
            add: c => hostClasses.add(c),
            remove: c => hostClasses.delete(c)
        },
        querySelector: sel => (sel === 'img.supratube-dearrow-overlay' ? mountedOverlay : null),
        appendChild(el) { mountedOverlay = el; }
    };
    const img = {
        dataset: {},
        parentElement: host,
        src: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        closest: sel => (sel === 'a[href]' ? { getAttribute: () => '/watch?v=dQw4w9WgXcQ' } : null)
    };
    const doc = {
        hidden: false,
        activeElement: { tagName: 'BODY' },
        documentElement: { dataset: {} },
        head: { appendChild: el => styles.set(el.id, el) },
        getElementById: id => styles.get(id) || null,
        createElement: tag => ({
            tagName: String(tag).toUpperCase(),
            className: '',
            alt: '',
            decoding: '',
            src: '',
            dataset: {},
            setAttribute() {},
            addEventListener(ev, fn) { overlayListeners.set(ev, fn); },
            remove() { mountedOverlay = null; }
        }),
        addEventListener(ev, fn) { docListeners.set(ev, fn); },
        removeEventListener(ev) { docListeners.delete(ev); },
        querySelectorAll: sel => {
            if (sel === 'img.supratube-dearrow-overlay') return mountedOverlay ? [mountedOverlay] : [];
            if (sel === '.supratube-dearrow-host') return hostClasses.has('supratube-dearrow-host') ? [host] : [];
            if (sel === 'img[data-st-dearrow-applied="1"]') return img.dataset.stDearrowApplied === '1' ? [img] : [];
            if (sel === 'img[data-st-dearrow-peeking="1"]') return [];
            return [img];
        }
    };
    const win = {
        setTimeout,
        clearTimeout,
        addEventListener(ev, fn) { winListeners.set(ev, fn); },
        removeEventListener(ev) { winListeners.delete(ev); }
    };
    const ctrl = createDearrowController({
        doc,
        win,
        requestFn: async () => ({
            status: 200,
            text: JSON.stringify({
                dQw4w9WgXcQ: { thumbnails: [{ timestamp: 22.5, votes: 2, original: false }] }
            })
        })
    });

    ctrl.tick({ enabled: true, shiftPeek: true });
    await new Promise(r => setTimeout(r, 220));
    assert.equal(img.src, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.ok(mountedOverlay);
    assert.equal(mountedOverlay.className, 'supratube-dearrow-overlay');
    assert.equal(mountedOverlay.src, 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=dQw4w9WgXcQ&time=22.5');
    assert.equal(mountedOverlay.dataset.stDearrowReady, '0');
    overlayListeners.get('load')?.();
    assert.equal(mountedOverlay.dataset.stDearrowReady, '1');
    const css = styles.get('supratube-dearrow-css')?.textContent || '';
    assert.match(css, /html\[data-supratube-dearrow-peek="1"\] img\.supratube-dearrow-overlay/);

    // ShiftLeft (repeat or key+location) toggles dataset instantly; ShiftRight and inputs are ignored
    winListeners.get('keydown')({ key: 'Shift', location: 2, target: { tagName: 'BODY' } });
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, undefined);
    winListeners.get('keydown')({ code: 'ShiftLeft', target: { tagName: 'INPUT' } });
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, undefined);

    winListeners.get('keydown')({ code: 'ShiftLeft', repeat: true, target: { tagName: 'BODY' } });
    assert.equal(ctrl.isPeeking(), true);
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, '1');
    winListeners.get('keyup')({ code: 'ShiftLeft', key: 'Shift', shiftKey: false });
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, undefined);

    // key: Shift + location: 1 fallback works too, and blur clears it
    winListeners.get('keydown')({ key: 'Shift', location: 1, target: doc });
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, '1');
    winListeners.get('blur')();
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, undefined);

    // Overlay error removes overlay cleanly without touching original img
    overlayListeners.get('error')?.();
    assert.equal(mountedOverlay, null);
    assert.equal(img.src, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.equal(img.dataset.stDearrowFailed, '1');

    ctrl.destroy();
    assert.equal(winListeners.size, 0);
    assert.equal(docListeners.size, 0);
});

test('buildDearrowThumbnailUrl supports automatic no-time endpoint and rejects invalid timestamps', () => {
    const id = 'q6fgVVmdpgY';
    assert.equal(
        buildDearrowThumbnailUrl(id),
        'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=q6fgVVmdpgY'
    );
    assert.equal(
        buildDearrowThumbnailUrl(id, null),
        'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=q6fgVVmdpgY'
    );
    assert.equal(buildDearrowThumbnailUrl(id, -1), '');
    assert.equal(buildDearrowThumbnailUrl(id, NaN), '');
    assert.equal(buildDearrowThumbnailUrl(''), '');
});

test('parseDearrowBranding sets keepOriginal when community voted original and keeps false for empty thumbnails', () => {
    const id = 'abc123DEF45';
    const rawOriginal = JSON.stringify({
        [id]: {
            thumbnails: [{ timestamp: null, votes: 3, locked: false, original: true }]
        }
    });
    const parsedOrig = parseDearrowBranding(rawOriginal, id);
    assert.equal(parsedOrig.thumbnailTime, null);
    assert.equal(parsedOrig.keepOriginal, true);

    const rawEmpty = JSON.stringify({
        [id]: { thumbnails: [] }
    });
    const parsedEmpty = parseDearrowBranding(rawEmpty, id);
    assert.equal(parsedEmpty.thumbnailTime, null);
    assert.equal(parsedEmpty.keepOriginal, false);
});

test('extractVideoIdFromThumbnail ignores images inside avatar wrapper classes', () => {
    const avatarInDiv = {
        dataset: {},
        src: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        getAttribute: k => (k === 'src' ? 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' : null),
        closest: sel => (sel.includes('avatar') ? { className: 'ytSpecAvatarShapeAvatarSizeMed' } : null)
    };
    assert.equal(extractVideoIdFromThumbnail(avatarInDiv), '');
});

test('createDearrowController preserves absolute host position, falls back to no-time DeArrow thumbnail, and caches keepOriginal on error', async () => {
    const styles = new Map();
    const absHostClasses = new Set();
    const staticHostClasses = new Set();
    let absOverlay = null;
    let staticOverlay = null;
    const absListeners = new Map();

    const makeHost = (clsSet, getOv, setOv) => ({
        classList: { add: c => clsSet.add(c), remove: c => clsSet.delete(c) },
        querySelector: sel => (sel === 'img.supratube-dearrow-overlay' ? getOv() : null),
        appendChild: el => setOv(el)
    });
    const absHost = makeHost(absHostClasses, () => absOverlay, el => { absOverlay = el; });
    const staticHost = makeHost(staticHostClasses, () => staticOverlay, el => { staticOverlay = el; });

    const imgAbs = {
        dataset: {},
        parentElement: absHost,
        src: 'https://i.ytimg.com/vi/hUYP14z7zOQ/hqdefault.jpg',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        closest: sel => (sel === 'a[href]' ? { getAttribute: () => '/watch?v=hUYP14z7zOQ' } : null)
    };
    const imgStatic = {
        dataset: {},
        parentElement: staticHost,
        src: 'https://i.ytimg.com/vi/F9VBvD4c7S0/hqdefault.jpg',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        closest: sel => (sel === 'a[href]' ? { getAttribute: () => '/watch?v=F9VBvD4c7S0' } : null)
    };

    const doc = {
        documentElement: { dataset: {} },
        head: { appendChild: el => styles.set(el.id, el) },
        getElementById: id => styles.get(id) || null,
        createElement: tag => {
            const el = {
                tagName: String(tag).toUpperCase(),
                className: '',
                alt: '',
                decoding: '',
                src: '',
                dataset: {},
                setAttribute() {},
                addEventListener(ev, fn) {
                    if (el === absOverlay || !absOverlay) absListeners.set(ev, fn);
                },
                remove() {
                    if (el === absOverlay) absOverlay = null;
                    if (el === staticOverlay) staticOverlay = null;
                }
            };
            return el;
        },
        querySelectorAll: sel => {
            if (sel === 'img.supratube-dearrow-overlay') return [absOverlay, staticOverlay].filter(Boolean);
            if (sel === '.supratube-dearrow-host') return staticHostClasses.has('supratube-dearrow-host') ? [staticHost] : [];
            if (sel === 'img[data-st-dearrow-applied="1"]') return [imgAbs, imgStatic].filter(i => i.dataset.stDearrowApplied === '1');
            return [imgAbs, imgStatic];
        }
    };
    const win = {
        setTimeout,
        clearTimeout,
        getComputedStyle: el => ({ position: el === absHost ? 'absolute' : 'static' })
    };
    const ctrl = createDearrowController({
        doc,
        win,
        requestFn: async () => ({ status: 200, text: '{}' })
    });

    ctrl.tick({ enabled: true, shiftPeek: true });
    await new Promise(r => setTimeout(r, 220));

    // CSS must not use !important on position: relative
    const css = styles.get('supratube-dearrow-css')?.textContent || '';
    assert.doesNotMatch(css, /position:\s*relative\s*!important/);

    // Absolute host must not receive supratube-dearrow-host; static host must receive it
    assert.equal(absHostClasses.has('supratube-dearrow-host'), false);
    assert.equal(staticHostClasses.has('supratube-dearrow-host'), true);

    // Fallback no-time URLs mounted for both videos
    assert.ok(absOverlay);
    assert.equal(absOverlay.src, 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=hUYP14z7zOQ');
    assert.ok(staticOverlay);
    assert.equal(staticOverlay.src, 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=F9VBvD4c7S0');

    // Error (e.g. HTTP 204) removes overlay and caches keepOriginal so next tick does not remount
    absListeners.get('error')?.();
    assert.equal(absOverlay, null);
    assert.equal(imgAbs.dataset.stDearrowFailed, '1');
    delete imgAbs.dataset.stDearrowFailed;
    ctrl.tick({ enabled: true, shiftPeek: true });
    await new Promise(r => setTimeout(r, 50));
    assert.equal(absOverlay, null);

    ctrl.destroy();
});
