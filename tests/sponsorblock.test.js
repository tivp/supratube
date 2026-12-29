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
    pickContrastingTextColor,
    extractDescriptiveWord,
    syncDearrowShieldState,
    injectDearrowStyles,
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

test('createDearrowController toggles original thumbnails with Ctrl + Q and ignores unrelated keys/inputs', async () => {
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

    // Unrelated shortcuts, repeats, extra modifiers, and editable inputs must not toggle
    winListeners.get('keydown')({ code: 'ShiftLeft', key: 'Shift', repeat: false, target: { tagName: 'BODY' } });
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: false, repeat: false, target: { tagName: 'BODY' } });
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, shiftKey: true, repeat: false, target: { tagName: 'BODY' } });
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, altKey: true, repeat: false, target: { tagName: 'BODY' } });
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, repeat: true, target: { tagName: 'BODY' } });
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, repeat: false, target: { tagName: 'INPUT' } });
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(img.src, daUrl);

    // First Ctrl + Q toggles ON even if the same event fires on both window and document
    let prevented = 0;
    const toggleOnEv = {
        code: 'KeyQ',
        key: 'q',
        ctrlKey: true,
        repeat: false,
        target: { tagName: 'BODY' },
        preventDefault() { prevented++; }
    };
    winListeners.get('keydown')(toggleOnEv);
    docListeners.get('keydown')(toggleOnEv);
    assert.equal(prevented, 1);
    assert.equal(ctrl.isPeeking(), true);
    assert.equal(img.src, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    // Second Ctrl + Q toggles OFF and restores DeArrow
    const toggleOffEv = {
        code: 'KeyQ',
        key: 'q',
        ctrlKey: true,
        repeat: false,
        target: { tagName: 'BODY' },
        preventDefault() { prevented++; }
    };
    winListeners.get('keydown')(toggleOffEv);
    assert.equal(prevented, 2);
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(img.src, daUrl);

    // Turning shiftPeek off exits peek and ignores subsequent Ctrl + Q
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, repeat: false, target: { tagName: 'BODY' } });
    assert.equal(ctrl.isPeeking(), true);
    ctrl.tick({ enabled: true, shiftPeek: false });
    assert.equal(ctrl.isPeeking(), false);
    assert.equal(img.src, daUrl);
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, repeat: false, target: { tagName: 'BODY' } });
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

    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: false });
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

    // Unrelated keys and inputs are ignored; Ctrl + Q toggles dataset cleanly without double-toggling
    winListeners.get('keydown')({ key: 'Shift', location: 1, target: { tagName: 'BODY' } });
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, undefined);
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, target: { tagName: 'INPUT' } });
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, undefined);

    let prevented = 0;
    const evOn = { code: 'KeyQ', key: 'q', ctrlKey: true, repeat: false, target: { tagName: 'BODY' }, preventDefault() { prevented++; } };
    winListeners.get('keydown')(evOn);
    docListeners.get('keydown')(evOn);
    assert.equal(prevented, 1);
    assert.equal(ctrl.isPeeking(), true);
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, '1');

    // Second Ctrl + Q (even via uppercase key fallback) clears dataset back to DeArrow
    const evOff = { key: 'Q', ctrlKey: true, repeat: false, target: doc, preventDefault() { prevented++; } };
    winListeners.get('keydown')(evOff);
    assert.equal(prevented, 2);
    assert.equal(ctrl.isPeeking(), false);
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

    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: false });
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

    // Error (e.g. HTTP 204) removes overlay and caches noDearrowThumb so next tick does not remount when simpleFallback=false
    absListeners.get('error')?.();
    assert.equal(absOverlay, null);
    assert.equal(imgAbs.dataset.stDearrowFailed, '1');
    delete imgAbs.dataset.stDearrowFailed;
    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: false });
    await new Promise(r => setTimeout(r, 50));
    assert.equal(absOverlay, null);

    ctrl.destroy();
});

test('pickContrastingTextColor returns white on dark shades and black on light shades', () => {
    assert.equal(pickContrastingTextColor('#14532d'), '#ffffff');
    assert.equal(pickContrastingTextColor('#065f46'), '#ffffff');
    assert.equal(pickContrastingTextColor('#1e3a8a'), '#ffffff');
    assert.equal(pickContrastingTextColor('#86efac'), '#111111');
    assert.equal(pickContrastingTextColor('#bef264'), '#111111');
    assert.equal(pickContrastingTextColor('#fde047'), '#111111');
});

test('extractDescriptiveWord returns a single bold uppercase word without stopwords or brackets', () => {
    assert.equal(extractDescriptiveWord('Cómo reparar una bicicleta en 5 minutos [HD]'), 'REPARAR');
    assert.equal(extractDescriptiveWord('Digimon World OST - File City Night 1 Hour Perfect Loop'), 'DIGIMON');
    assert.equal(extractDescriptiveWord('Probando comida callejera en Japón'), 'COMIDA');
    assert.equal(extractDescriptiveWord(''), 'VIDEO');
});

test('createDearrowController mounts simple word overlay on DeArrow error, toggles with Ctrl + Q, and removes only simple overlays when disabled', async () => {
    const winListeners = new Map();
    const styles = new Map();
    let mountedEl = null;
    let photoListeners = new Map();

    const makeEl = tag => {
        const el = {
            tagName: String(tag).toUpperCase(),
            className: '',
            alt: '',
            decoding: '',
            src: '',
            textContent: '',
            style: {},
            dataset: {},
            children: [],
            setAttribute() {},
            appendChild(child) { el.children.push(child); },
            addEventListener(ev, fn) {
                if (el.tagName === 'IMG') photoListeners.set(ev, fn);
            },
            remove() {
                if (mountedEl === el) mountedEl = null;
            }
        };
        return el;
    };

    const host = {
        classList: { add() {}, remove() {} },
        querySelector: sel => {
            if (!mountedEl) return null;
            if (sel === 'img.supratube-dearrow-overlay') return mountedEl.tagName === 'IMG' ? mountedEl : null;
            if (sel === '.supratube-dearrow-simple') return mountedEl.className.includes('supratube-dearrow-simple') ? mountedEl : null;
            if (sel === '.supratube-dearrow-overlay') return mountedEl.className.includes('supratube-dearrow-overlay') ? mountedEl : null;
            return null;
        },
        appendChild(el) { mountedEl = el; }
    };
    const card = {
        querySelector: sel => (sel.includes('video-title') ? { textContent: 'Probando comida callejera en Japón [4K]', getAttribute: () => null } : null)
    };
    const img = {
        dataset: {},
        parentElement: host,
        src: 'https://i.ytimg.com/vi/rBq7RKbJVQA/hqdefault.jpg',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        closest: sel => {
            if (sel === 'a[href]') return { getAttribute: () => '/watch?v=rBq7RKbJVQA' };
            if (sel.includes('yt-lockup-view-model')) return card;
            return null;
        }
    };
    const doc = {
        documentElement: { dataset: {} },
        head: { appendChild: el => styles.set(el.id, el) },
        getElementById: id => styles.get(id) || null,
        createElement: makeEl,
        addEventListener() {},
        removeEventListener() {},
        querySelectorAll: sel => {
            if (sel === '.supratube-dearrow-simple') return mountedEl && mountedEl.className.includes('supratube-dearrow-simple') ? [mountedEl] : [];
            if (sel === '.supratube-dearrow-overlay') return mountedEl && mountedEl.className.includes('supratube-dearrow-overlay') ? [mountedEl] : [];
            if (sel === '.supratube-dearrow-host') return [];
            if (sel === 'img[data-st-dearrow-applied="1"]') return img.dataset.stDearrowApplied === '1' ? [img] : [];
            return [img];
        }
    };
    const win = {
        setTimeout,
        clearTimeout,
        getComputedStyle: () => ({ position: 'absolute' }),
        addEventListener(ev, fn) { winListeners.set(ev, fn); },
        removeEventListener(ev) { winListeners.delete(ev); }
    };

    const ctrl = createDearrowController({
        doc,
        win,
        requestFn: async () => ({ status: 200, text: '{}' })
    });

    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: true });
    await new Promise(r => setTimeout(r, 220));
    assert.equal(mountedEl.tagName, 'IMG');

    // Simulate HTTP 204 / failed DeArrow image load -> mounts simple colored word card
    photoListeners.get('error')?.();
    assert.ok(mountedEl);
    assert.equal(mountedEl.tagName, 'DIV');
    assert.match(mountedEl.className, /supratube-dearrow-simple/);
    assert.equal(mountedEl.dataset.stDearrowWord, 'COMIDA');
    assert.equal(mountedEl.children[0]?.textContent, 'COMIDA');
    assert.equal(mountedEl.style.color, pickContrastingTextColor(mountedEl.style.backgroundColor));
    assert.equal(img.dataset.stDearrowMode, 'simple');

    // Ctrl + Q hides simple overlay via shared peek dataset
    winListeners.get('keydown')({ code: 'KeyQ', key: 'q', ctrlKey: true, repeat: false, target: { tagName: 'BODY' }, preventDefault() {} });
    assert.equal(doc.documentElement.dataset.supratubeDearrowPeek, '1');
    const css = styles.get('supratube-dearrow-css')?.textContent || '';
    assert.match(css, /html\[data-supratube-dearrow-peek="1"\] \.supratube-dearrow-simple/);

    // Turning simpleFallback off removes simple overlay immediately
    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: false });
    assert.equal(mountedEl, null);
    assert.equal(img.dataset.stDearrowApplied, undefined);

    ctrl.destroy();
});

test('DeArrow black shield blocks unprocessed thumbnails, reveals only on keepOriginal or disabled simpleFallback, and clears on recycle/disable', async () => {
    const styles = new Map();
    let mountedEl = null;
    let photoListeners = new Map();
    let currentHref = '/watch?v=vidFirst001';

    const makeEl = tag => {
        const el = {
            tagName: String(tag).toUpperCase(),
            className: '',
            alt: '',
            decoding: '',
            src: '',
            textContent: '',
            style: {},
            dataset: {},
            children: [],
            setAttribute() {},
            appendChild(child) { el.children.push(child); },
            addEventListener(ev, fn) {
                if (el.tagName === 'IMG') photoListeners.set(ev, fn);
            },
            remove() {
                if (mountedEl === el) mountedEl = null;
            }
        };
        return el;
    };

    const host = {
        classList: { add() {}, remove() {} },
        querySelector: sel => {
            if (!mountedEl) return null;
            if (sel === 'img.supratube-dearrow-overlay') return mountedEl.tagName === 'IMG' ? mountedEl : null;
            if (sel === '.supratube-dearrow-simple') return mountedEl.className.includes('supratube-dearrow-simple') ? mountedEl : null;
            if (sel === '.supratube-dearrow-overlay') return mountedEl.className.includes('supratube-dearrow-overlay') ? mountedEl : null;
            return null;
        },
        appendChild(el) { mountedEl = el; }
    };
    const img = {
        dataset: {},
        parentElement: host,
        src: '',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        closest: sel => {
            if (sel === 'a[href]') return { getAttribute: () => currentHref };
            if (sel.includes('yt-thumbnail-view-model')) return {};
            return null;
        }
    };
    const doc = {
        documentElement: { dataset: {} },
        head: { appendChild: el => styles.set(el.id, el) },
        getElementById: id => styles.get(id) || null,
        createElement: makeEl,
        addEventListener() {},
        removeEventListener() {},
        querySelectorAll: sel => {
            if (sel === '.supratube-dearrow-simple') return mountedEl && mountedEl.className.includes('supratube-dearrow-simple') ? [mountedEl] : [];
            if (sel === '.supratube-dearrow-overlay') return mountedEl && mountedEl.className.includes('supratube-dearrow-overlay') ? [mountedEl] : [];
            if (sel === '.supratube-dearrow-host') return [];
            if (sel === 'img[data-st-dearrow-applied="1"]') return img.dataset.stDearrowApplied === '1' ? [img] : [];
            if (sel === 'img[data-st-dearrow-reveal="1"]') return img.dataset.stDearrowReveal === '1' ? [img] : [];
            return [img];
        }
    };
    const win = {
        setTimeout,
        clearTimeout,
        getComputedStyle: () => ({ position: 'absolute' })
    };

    // Pure shield helper and CSS rules
    syncDearrowShieldState(doc, true);
    assert.equal(doc.documentElement.dataset.supratubeDearrow, '1');
    injectDearrowStyles(doc);
    const css = styles.get('supratube-dearrow-css')?.textContent || '';
    assert.match(css, /background-color:\s*#000000\s*!important/);
    assert.match(css, /html\[data-supratube-dearrow="1"\]:not\(\[data-supratube-dearrow-peek="1"\]\) ytd-thumbnail img:not\(\.supratube-dearrow-overlay\):not\(\[data-st-dearrow-reveal="1"\]\)/);
    assert.match(css, /opacity:\s*0\s*!important;\s*visibility:\s*hidden\s*!important;/);

    const ctrl = createDearrowController({
        doc,
        win,
        requestFn: async url => {
            if (url.endsWith('/' + '0000')) return { status: 200, text: '{}' };
            return { status: 200, text: '{}' };
        }
    });

    // Starts fetching overlay even when raw img src is still empty, keeping shield ON and no reveal
    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: true });
    await new Promise(r => setTimeout(r, 220));
    assert.equal(doc.documentElement.dataset.supratubeDearrow, '1');
    assert.equal(img.dataset.stDearrowReveal, undefined);
    assert.equal(mountedEl.tagName, 'IMG');

    // Error with simpleFallback:true mounts simple card and NEVER reveals raw clickbait img
    photoListeners.get('error')?.();
    assert.equal(mountedEl.tagName, 'DIV');
    assert.equal(img.dataset.stDearrowReveal, undefined);

    // Turning simpleFallback off reveals original cleanly so card does not stay permanently black
    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: false });
    assert.equal(mountedEl, null);
    assert.equal(img.dataset.stDearrowReveal, '1');

    // Recycling SPA card to a new video clears stDearrowReveal immediately back to black
    currentHref = '/watch?v=vidNext0002';
    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: false });
    assert.equal(img.dataset.stDearrowReveal, undefined);

    // Disabling DeArrow removes shield dataset and clears reveal flag
    ctrl.tick({ enabled: false, shiftPeek: true, simpleFallback: false });
    assert.equal(doc.documentElement.dataset.supratubeDearrow, undefined);
    assert.equal(img.dataset.stDearrowReveal, undefined);

    ctrl.destroy();
});

test('createDearrowController prioritizes visible viewport cards FIFO, skips hidden/far-offscreen cards, and rescans on scroll', async () => {
    const winListeners = new Map();
    const fetchedPrefixes = [];
    const makeCardImg = (vid, top, bottom, { hidden = false, width = 320, height = 180 } = {}) => ({
        dataset: {},
        src: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        getAttribute(k) { return k === 'src' ? this.src : null; },
        getBoundingClientRect: () => ({ top, bottom, width, height }),
        closest: sel => {
            if (sel.includes('ytd-browse[hidden]')) return hidden ? {} : null;
            if (sel === 'a[href]') return { getAttribute: () => `/watch?v=${vid}` };
            return null;
        }
    });

    const hiddenImg = makeCardImg('hidCard0001', 100, 280, { hidden: true });
    const nearImg = makeCardImg('nearCard001', 1100, 1280);
    const visImg1 = makeCardImg('visCard0001', 100, 280);
    const visImg2 = makeCardImg('visCard0002', 320, 500);
    const farImg = makeCardImg('farCard0001', 2600, 2780);
    const imgs = [hiddenImg, nearImg, visImg1, visImg2, farImg];

    const doc = {
        documentElement: { dataset: {} },
        querySelectorAll: () => imgs
    };
    const win = {
        innerHeight: 900,
        setTimeout,
        clearTimeout,
        addEventListener(ev, fn) { winListeners.set(ev, fn); },
        removeEventListener(ev) { winListeners.delete(ev); }
    };

    const ctrl = createDearrowController({
        doc,
        win,
        requestFn: async url => {
            fetchedPrefixes.push(url.split('/').pop());
            return { status: 200, text: '{}' };
        }
    });

    const { sha256Prefix } = await import('../modules/sponsorblock.js');
    const pHidden = await sha256Prefix('hidCard0001');
    const pNear = await sha256Prefix('nearCard001');
    const pVis1 = await sha256Prefix('visCard0001');
    const pVis2 = await sha256Prefix('visCard0002');
    const pFar = await sha256Prefix('farCard0001');

    ctrl.tick({ enabled: true });
    await new Promise(r => setTimeout(r, 120));

    // Visible cards must run FIFO BEFORE near off-screen card; hidden and far cards must be skipped
    assert.deepEqual(fetchedPrefixes.slice(0, 3), [pVis1, pVis2, pNear]);
    assert.equal(fetchedPrefixes.includes(pHidden), false);
    assert.equal(fetchedPrefixes.includes(pFar), false);

    // Scroll far card into viewport -> scroll listener triggers rescan and fetches it
    farImg.getBoundingClientRect = () => ({ top: 200, bottom: 380, width: 320, height: 180 });
    winListeners.get('scroll')?.();
    await new Promise(r => setTimeout(r, 200));
    assert.equal(fetchedPrefixes.includes(pFar), true);

    ctrl.destroy();
    assert.equal(winListeners.has('scroll'), false);
});

test('createDearrowController promotes inline yt-image host to parent thumbnail anchor and reads playlist #video-title before generic [title]', async () => {
    const styles = new Map();
    const ytImgClasses = new Set();
    const anchorChildren = [];
    const ytImgChildren = [];
    let photoListeners = new Map();
    let mountedEl = null;

    const overlaysNode = { tagName: 'DIV', id: 'overlays' };
    const anchor = {
        tagName: 'A',
        id: 'thumbnail',
        classList: { add() {}, remove() {} },
        querySelector: sel => {
            if (!mountedEl) return null;
            if (sel === 'img.supratube-dearrow-overlay') return mountedEl.tagName === 'IMG' ? mountedEl : null;
            if (sel === '.supratube-dearrow-simple') return mountedEl.className.includes('supratube-dearrow-simple') ? mountedEl : null;
            if (sel === '.supratube-dearrow-overlay') return mountedEl.className.includes('supratube-dearrow-overlay') ? mountedEl : null;
            return null;
        },
        appendChild(el) {
            mountedEl = el;
            anchorChildren.push(el);
        },
        insertBefore(el, ref) {
            mountedEl = el;
            const idx = anchorChildren.indexOf(ref);
            if (idx >= 0) anchorChildren.splice(idx, 0, el);
            else anchorChildren.push(el);
        }
    };
    const ytImage = {
        tagName: 'YT-IMAGE',
        parentElement: anchor,
        nextSibling: overlaysNode,
        classList: {
            add: c => ytImgClasses.add(c),
            remove: c => ytImgClasses.delete(c)
        },
        appendChild(el) { ytImgChildren.push(el); }
    };
    anchorChildren.push(ytImage, overlaysNode);

    const card = {
        querySelector: sel => {
            if (sel.includes('#video-title')) {
                return {
                    getAttribute: () => null,
                    textContent: 'Roblox Break In OST - Scary Larry Boss Fight Extended'
                };
            }
            if (sel === '[title]') {
                return { getAttribute: () => 'true', textContent: '' };
            }
            return null;
        }
    };
    const img = {
        dataset: {},
        parentElement: ytImage,
        src: 'https://i.ytimg.com/vi/plItem00001/hqdefault.jpg',
        getAttribute(k) { return k === 'src' ? this.src : null; },
        closest: sel => {
            if (sel === 'a[href]') return { getAttribute: () => '/watch?v=plItem00001&list=PL123' };
            if (sel.includes('ytd-playlist-panel-video-renderer')) return card;
            if (sel.includes('ytd-thumbnail')) return anchor;
            return null;
        }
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
                textContent: '',
                style: {},
                dataset: {},
                children: [],
                setAttribute() {},
                appendChild(child) { el.children.push(child); },
                addEventListener(ev, fn) {
                    if (el.tagName === 'IMG') photoListeners.set(ev, fn);
                },
                remove() {
                    const idx = anchorChildren.indexOf(el);
                    if (idx >= 0) anchorChildren.splice(idx, 1);
                    if (mountedEl === el) mountedEl = null;
                }
            };
            return el;
        },
        querySelectorAll: sel => {
            if (sel === '.supratube-dearrow-simple') return mountedEl && mountedEl.className.includes('supratube-dearrow-simple') ? [mountedEl] : [];
            if (sel === '.supratube-dearrow-overlay') return mountedEl ? [mountedEl] : [];
            if (sel === '.supratube-dearrow-host') return [];
            if (sel === 'img[data-st-dearrow-applied="1"]') return img.dataset.stDearrowApplied === '1' ? [img] : [];
            return [img];
        }
    };
    const win = {
        setTimeout,
        clearTimeout,
        getComputedStyle: el => {
            if (el === ytImage) return { display: 'inline', position: 'relative' };
            if (el === anchor) return { display: 'block', position: 'absolute' };
            return { display: 'block', position: 'static' };
        }
    };

    const ctrl = createDearrowController({
        doc,
        win,
        requestFn: async () => ({ status: 200, text: '{}' })
    });

    ctrl.tick({ enabled: true, shiftPeek: true, simpleFallback: true });
    await new Promise(r => setTimeout(r, 220));

    // Photo overlay must mount into <A> right after <YT-IMAGE> (before #overlays), never inside <YT-IMAGE>
    assert.equal(ytImgChildren.length, 0);
    assert.equal(ytImgClasses.has('supratube-dearrow-host'), false);
    assert.equal(anchorChildren[1]?.tagName, 'IMG');
    assert.equal(anchorChildren[2], overlaysNode);

    // On HTTP 204 / error, simple card must also mount into <A> before #overlays with word ROBLOX (not TRUE)
    photoListeners.get('error')?.();
    assert.equal(ytImgChildren.length, 0);
    assert.equal(anchorChildren[1]?.tagName, 'DIV');
    assert.equal(anchorChildren[1]?.dataset?.stDearrowWord, 'ROBLOX');
    assert.equal(anchorChildren[2], overlaysNode);

    ctrl.destroy();
});
