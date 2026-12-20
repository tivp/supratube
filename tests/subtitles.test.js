import test from 'node:test';
import assert from 'node:assert/strict';
import {
    detectVideoAudioLang,
    chooseSubtitleAction,
    buildPlayerTrackArg,
    buildTranscriptPanelParams,
    parseTimestampSeconds,
    parseTranscriptPanelResponse,
    parseJson3Cues,
    splitTranslatedTextIntoTimedChunks,
    translateCueBatch,
    installTimedtextMonitor,
    clearFallbackCaptions,
    applySmartSubtitles,
    decodeHtmlEntities,
    parseTimedtextResponseText,
    getTtState,
    fetchTranscriptViaGetPanel,
    encodeBase64Bytes,
    ensureAiSubtitleButton,
    removeAiSubtitleButtons,
    IA_SHORTCUT_KEY,
    startManualAiCaptions,
    startBackgroundAiPretranscribe,
    stopBackgroundAiPretranscribe,
    restartActiveAiCaptionsIfRunning,
    isFallbackCaptionsActive,
    resolveAsrEngineChoice,
    formatAsrEngineLabel,
    detectTextLanguageHint,
    formatTraditionalTwoLines,
    createLiveTraditionalSegmenter,
    cloneYouTubeSettingsGearSvg,
    renderOverlayCaptionLines,
    resolveAiTranslatePrefs,
    wrapIntoRollupLines,
    resolveRollupCueDisplay,
    parseMp4Timescale,
    parseMp4TfdtSec,
    parseWebmTimecodeScale,
    parseWebmClusterStartSec,
    normalizeWebmSegmentSize,
    mergeSrtSegmentCues,
    selectNextPretranscribeSegment,
    formatSrtTimestamp,
    buildSrtTextFromCues,
    findBestUserAudioTrack,
    applyPreferredAudioTrack,
    markManualAudioTrackSelection,
    partitionSegmentsForParallelWorkers,
    parseMp4SidxFragments,
    resolveTorrentAudioManifest,
    selectBestDirectAudioFormat,
    buildChunkedWindowsFromPcm16,
    resolveVideoDurationSec
} from '../modules/subtitles.js';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { selectActivePlayer } from '../modules/utils.js';

test('detectVideoAudioLang inspects active dubbed audio track first, then default audio, then asr caption', () => {
    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: { id: 'es-419.10' },
            captionTracks: [{ languageCode: 'en', kind: 'asr', vssId: 'a.en' }]
        }),
        'es'
    );
    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: null,
            adaptiveFormats: [{ audioTrack: { id: 'en.4', audioIsDefault: true } }],
            captionTracks: [{ languageCode: 'es-MX', vssId: '.es-MX' }]
        }),
        'en'
    );
    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: null,
            adaptiveFormats: [],
            captionTracks: [
                { languageCode: 'es-419', vssId: '.es-419' },
                { languageCode: 'en', kind: 'asr', vssId: 'a.en' }
            ]
        }),
        'en'
    );
});

test('chooseSubtitleAction preserves user-enabled subtitles on Spanish video and disables only script-enabled ones', () => {
    const keepUser = chooseSubtitleAction({
        videoLang: 'es-MX',
        userLang: 'es',
        captionTracks: [{ languageCode: 'es-MX', kind: 'asr', vssId: 'a.es-MX' }],
        translationLanguages: [],
        captionsCurrentlyOn: true,
        autoActivatedByScript: false
    });
    assert.equal(keepUser.action, 'noop');

    const turnOffScript = chooseSubtitleAction({
        videoLang: 'es-ES',
        userLang: 'es',
        captionTracks: [{ languageCode: 'es-ES', kind: 'asr', vssId: 'a.es-ES' }],
        translationLanguages: [],
        captionsCurrentlyOn: true,
        autoActivatedByScript: true
    });
    assert.equal(turnOffScript.action, 'disable');
});

test('chooseSubtitleAction selects native es/es-419/es-MX/asr track before falling back to en -> auto-translate es', () => {
    const directEs = chooseSubtitleAction({
        videoLang: 'en',
        userLang: 'es',
        captionTracks: [
            { languageCode: 'en', kind: 'asr', vssId: 'a.en', isTranslatable: true },
            { languageCode: 'es-419', vssId: '.es-419', name: { simpleText: 'Español (Latinoamérica)' } }
        ],
        translationLanguages: [{ languageCode: 'es', languageName: { simpleText: 'Español' } }],
        captionsCurrentlyOn: false,
        autoActivatedByScript: false
    });
    assert.equal(directEs.action, 'select_native');
    assert.equal(directEs.track.languageCode, 'es-419');

    const fallbackTranslate = chooseSubtitleAction({
        videoLang: 'en',
        userLang: 'es',
        captionTracks: [
            { languageCode: 'fr', vssId: '.fr', isTranslatable: true },
            { languageCode: 'en', kind: 'asr', vssId: 'a.en', isTranslatable: true, name: { simpleText: 'English (auto-generated)' } }
        ],
        translationLanguages: [{ languageCode: 'es', languageName: { simpleText: 'Español' } }],
        captionsCurrentlyOn: false,
        autoActivatedByScript: false
    });
    assert.equal(fallbackTranslate.action, 'translate');
    assert.equal(fallbackTranslate.sourceTrack.languageCode, 'en');
    assert.equal(fallbackTranslate.translationTarget.languageCode, 'es');
});

test('applySmartSubtitles preserves native tracklist metadata in one single setOption without burst toggleSubtitles spam', async () => {
    const setOptionCalls = [];
    let toggled = false;
    let currentTrack = {};
    let subsOn = false;
    const player = {
        loadModule: () => {},
        isSubtitlesOn: () => subsOn,
        toggleSubtitles: () => {
            toggled = true;
            subsOn = !subsOn;
        },
        getOption: (mod, key) => {
            if (key === 'tracklist') {
                return [{
                    languageCode: 'en',
                    kind: 'asr',
                    vss_id: 'a.en',
                    id: 'cap-id-1',
                    is_servable: true,
                    is_translateable: true,
                    displayName: 'English (auto-generated)'
                }];
            }
            if (key === 'track') return currentTrack;
            return null;
        },
        setOption: (mod, key, val) => {
            setOptionCalls.push([mod, key, structuredClone(val)]);
            if (key === 'track') {
                currentTrack = structuredClone(val);
                subsOn = Boolean(val?.languageCode);
            }
        },
        getPlayerResponse: () => ({
            captions: {
                playerCaptionsTracklistRenderer: {
                    captionTracks: [{ languageCode: 'en', kind: 'asr', vssId: 'a.en', isTranslatable: true }],
                    translationLanguages: [{ languageCode: 'es', languageName: { simpleText: 'Español' } }]
                }
            }
        })
    };
    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };

    await applySmartSubtitles(player, {
        enabled: true,
        userLang: 'es',
        storage,
        doc: { querySelector: () => ({ getAttribute: () => 'false' }) },
        scheduleFn: fn => fn(),
        skipFallbackCheck: true
    });

    assert.equal(toggled, false);
    assert.equal(store.get('supratube_cc_auto'), '1');
    assert.equal(setOptionCalls.length, 1);
    assert.equal(setOptionCalls[0][2].languageCode, 'en');
    assert.equal(setOptionCalls[0][2].id, 'cap-id-1');
    assert.equal(setOptionCalls[0][2].is_servable, true);
    assert.equal(setOptionCalls[0][2].translationLanguage.languageCode, 'es');
    assert.equal(buildPlayerTrackArg({ languageCode: 'es', vssId: '.es' }).vss_id, '.es');
});

test('detectVideoAudioLang handles Shorts und tracks, protobuf IDs, getLanguageInfo, Vb, and respects active AI auto-dubbed audio', () => {
    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: { id: 'und', getLanguageInfo: () => ({ id: 'und', isAutoDubbed: false }) },
            captionTracks: [{ languageCode: 'es', kind: 'asr', vssId: 'a.es' }]
        }),
        'es'
    );

    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: {
                id: '251;ChQKBWFjb250EgtkdWJiZWQtYXV0bwoNCgRsYW5nEgVlcy1VUw',
                isAutoDubbed: () => true,
                getLanguageInfo: () => ({ id: 'es-US.10', isAutoDubbed: true })
            },
            availableAudioTracks: [
                {
                    id: '251;ChQKBWFjb250EgtkdWJiZWQtYXV0bwoNCgRsYW5nEgVlcy1VUw',
                    isAutoDubbed: () => true,
                    getLanguageInfo: () => ({ id: 'es-US.10', isAutoDubbed: true })
                },
                {
                    id: '251;ChEKBWFjb250EghvcmlnaW5hbAoICgNkcmMSATEKDQoEbGFuZxIFZW4tVVM',
                    isAutoDubbed: () => false,
                    getLanguageInfo: () => ({ id: 'en-US.4', isAutoDubbed: false })
                }
            ],
            captionTracks: [{ languageCode: 'en', kind: 'asr', vssId: 'a.en' }]
        }),
        'es'
    );

    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: { id: '251;ChQKBWFjb250EgtkdWJiZWQtYXV0bwoNCgRsYW5nEgVlcy1VUw' },
            captionTracks: [{ languageCode: 'en', kind: 'asr', vssId: 'a.en' }]
        }),
        'es'
    );

    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: {
                Vb: { id: 'es-US.3', name: 'Español (US)', isAutoDubbed: true }
            },
            captionTracks: [{ languageCode: 'en', kind: 'asr', vssId: 'a.en' }]
        }),
        'es'
    );

    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: null,
            availableAudioTracks: [
                { getIsDefault: () => false, getLanguageInfo: () => ({ getId: () => 'en.4' }) },
                { getIsDefault: () => true, getLanguageInfo: () => ({ getId: () => 'es-419.3', isAutoDubbed: true }) }
            ],
            captionTracks: [{ languageCode: 'en', kind: 'asr', vssId: 'a.en' }]
        }),
        'es'
    );

    assert.equal(
        detectVideoAudioLang({
            activeAudioTrack: {
                id: '251;ChEKBWFjb250EghvcmlnaW5hbAoNCgRsYW5nEgVlcy1VUw',
                isAutoDubbed: () => false,
                getLanguageInfo: () => ({ id: 'es-US.4', isAutoDubbed: false })
            },
            captionTracks: [{ languageCode: 'es', kind: 'asr', vssId: 'a.es' }]
        }),
        'es'
    );
});

test('applySmartSubtitles activates and cleans up captions properly on #shorts-player across swipes', async () => {
    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };

    const setOptionCalls = [];
    let toggled = false;
    let currentTrack = {};
    let subsOn = false;

    const fakeShortsPlayer = {
        id: 'shorts-player',
        querySelector: () => null,
        getVideoData: () => ({ video_id: 'KBIKtrmM80Y' }),
        loadModule: () => {},
        isSubtitlesOn: () => subsOn,
        toggleSubtitles: () => {
            toggled = true;
            subsOn = !subsOn;
        },
        getAudioTrack: () => ({
            id: '251;ChEKBWFjb250EghvcmlnaW5hbAoICgNkcmMSATEKDQoEbGFuZxIFZW4tVVM',
            isAutoDubbed: () => false,
            getLanguageInfo: () => ({ id: 'en-US.4', isAutoDubbed: false })
        }),
        getAvailableAudioTracks: () => [
            {
                id: '251;ChEKBWFjb250EghvcmlnaW5hbAoICgNkcmMSATEKDQoEbGFuZxIFZW4tVVM',
                isAutoDubbed: () => false,
                getLanguageInfo: () => ({ id: 'en-US.4', isAutoDubbed: false })
            }
        ],
        getOption: (mod, key) => {
            if (key === 'tracklist') {
                return [{ languageCode: 'en', kind: 'asr', vss_id: 'a.en', is_translateable: true, languageName: 'Inglés (generado automáticamente)' }];
            }
            if (key === 'track') return currentTrack;
            return null;
        },
        setOption: (mod, key, val) => {
            setOptionCalls.push([mod, key, structuredClone(val)]);
            if (key === 'track') {
                currentTrack = structuredClone(val);
                subsOn = Boolean(val?.languageCode);
            }
        },
        getPlayerResponse: () => ({
            videoDetails: { videoId: 'KBIKtrmM80Y' },
            captions: {
                playerCaptionsTracklistRenderer: {
                    translationLanguages: [{ languageCode: 'es', languageName: { simpleText: 'Español' } }]
                }
            }
        })
    };

    const staleMovieDoc = { querySelector: () => ({ getAttribute: () => 'true' }) };

    // 1. Stale video id mid-swipe should bail out without touching options
    const mismatched = await applySmartSubtitles(fakeShortsPlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'DIFFERENT01',
        storage,
        doc: staleMovieDoc,
        scheduleFn: fn => fn()
    });
    assert.equal(mismatched, false);
    assert.equal(setOptionCalls.length, 0);

    // 2. Foreign Short starting with subtitles OFF ignores movie_player's aria-pressed=true button
    const applied = await applySmartSubtitles(fakeShortsPlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'KBIKtrmM80Y',
        storage,
        doc: staleMovieDoc,
        scheduleFn: fn => fn(),
        skipFallbackCheck: true
    });
    assert.equal(applied, true);
    assert.equal(subsOn, true);
    assert.equal(toggled, false);
    assert.equal(store.get('supratube_cc_auto'), '1');
    assert.equal(currentTrack.translationLanguage?.languageCode, 'es');

    // 3. Re-running on same Short when en >> es is already active is idempotent (0 new calls, no toggle OFF)
    const callsBeforeRepeat = setOptionCalls.length;
    toggled = false;
    await applySmartSubtitles(fakeShortsPlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'KBIKtrmM80Y',
        storage,
        doc: staleMovieDoc,
        scheduleFn: fn => fn(),
        skipFallbackCheck: true
    });
    assert.equal(toggled, false);
    assert.equal(setOptionCalls.length, callsBeforeRepeat);

    // 4. Swipe onto a native Spanish Short disables auto-activated captions even without .ytp-subtitles-button
    fakeShortsPlayer.getVideoData = () => ({ video_id: 'oI1_rZesMIU' });
    fakeShortsPlayer.getAudioTrack = () => ({ id: 'und', getLanguageInfo: () => ({ id: 'und', isAutoDubbed: false }) });
    fakeShortsPlayer.getAvailableAudioTracks = () => [];
    fakeShortsPlayer.getOption = (mod, key) => {
        if (key === 'tracklist') return [{ languageCode: 'es', kind: 'asr', vss_id: 'a.es', languageName: 'Español (generado automáticamente)' }];
        if (key === 'track') return currentTrack;
        return null;
    };
    fakeShortsPlayer.getPlayerResponse = () => ({
        videoDetails: { videoId: 'oI1_rZesMIU' },
        captions: { playerCaptionsTracklistRenderer: { translationLanguages: [] } }
    });

    const disabled = await applySmartSubtitles(fakeShortsPlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'oI1_rZesMIU',
        storage,
        doc: staleMovieDoc,
        scheduleFn: fn => fn(),
        skipFallbackCheck: true
    });
    assert.equal(disabled, true);
    assert.equal(subsOn, false);
    assert.equal(store.get('supratube_cc_auto'), '0');
});

test('buildTranscriptPanelParams and parseTranscriptPanelResponse handle modern YouTube get_panel segments', () => {
    assert.equal(buildTranscriptPanelParams('gSGe94zTyF4'), 'qgkPCgtnU0dlOTR6VHlGNBgB');
    assert.equal(buildTranscriptPanelParams('KBIKtrmM80Y'), 'qgkPCgtLQklLdHJtTTgwWRgB');
    assert.equal(parseTimestampSeconds('0:03'), 3);
    assert.equal(parseTimestampSeconds('1:02:03'), 3723);

    const samplePayload = {
        content: {
            items: [
                {
                    timelineItemViewModel: {
                        timestamp: '0:03',
                        contentItems: [{
                            transcriptSegmentViewModel: {
                                simpleText: 'Hello Amy.',
                                timestamp: '0:03'
                            }
                        }]
                    }
                },
                {
                    timelineItemViewModel: {
                        timestamp: '0:10',
                        onTap: { innertubeCommand: { watchEndpoint: { startTimeSeconds: 10 } } },
                        contentItems: [{
                            transcriptSegmentViewModel: {
                                simpleText: 'And then there was Jim the Fish.',
                                timestamp: '0:10'
                            }
                        }]
                    }
                }
            ]
        }
    };
    const parsed = parseTranscriptPanelResponse(samplePayload);
    assert.equal(parsed.length, 2);
    assert.deepEqual(parsed[0], { start: 3, end: 10, text: 'Hello Amy.' });
    assert.deepEqual(parsed[1], { start: 10, end: 16, text: 'And then there was Jim the Fish.' });

    const json3 = parseJson3Cues({
        events: [
            { tStartMs: 3000, dDurationMs: 2500, segs: [{ utf8: 'Hello ' }, { utf8: 'world' }] },
            { tStartMs: 5500, dDurationMs: 1000, segs: [{ utf8: '\n' }] }
        ]
    });
    assert.deepEqual(json3, [{ start: 3, end: 5.5, text: 'Hello world' }]);
});

test('splitTranslatedTextIntoTimedChunks splits long translated blocks cleanly within cue duration', () => {
    const longText = 'Me encanta Doctor Who desde que era niño y solía escribir cartas de fan y así convertirme en Doctor Who fue algo increíble.';
    const chunks = splitTranslatedTextIntoTimedChunks(0, 10, longText, 60);
    assert.ok(chunks.length >= 2);
    for (const c of chunks) {
        assert.ok(c.text.length <= 65, `chunk too long: ${c.text}`);
        assert.ok(c.end > c.start);
    }
    assert.equal(chunks[0].start, 0);
    assert.ok(Math.abs(chunks[chunks.length - 1].end - 10) < 0.001);
});

test('translateCueBatch translates newline-joined cues via gtx (url, opts) and falls back cleanly', async () => {
    const out = await translateCueBatch({
        texts: ['Hello Amy.', 'Nice bow tie.'],
        sourceLang: 'en',
        targetLang: 'es',
        requestFn: async (url, opts) => {
            assert.match(String(url), /translate\.googleapis\.com\/translate_a\/single/);
            assert.equal(opts.method, 'POST');
            assert.match(String(opts.body), /q=Hello/);
            return {
                status: 200,
                text: JSON.stringify({
                    sentences: [{ trans: 'Hola Amy.\n' }, { trans: 'Linda pajarita.' }]
                })
            };
        }
    });
    assert.deepEqual(out, ['Hola Amy.', 'Linda pajarita.']);
});

test('applySmartSubtitles activates get_panel + translated overlay when timedtext returns 429 and clears on disable', async () => {
    const elements = new Map();
    const createEl = tag => {
        const el = {
            tagName: tag.toUpperCase(),
            id: '',
            className: '',
            textContent: '',
            style: {},
            dataset: {},
            children: [],
            setAttribute(k, v) { this[k] = v; },
            getAttribute(k) { return this[k] ?? null; },
            appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
            remove() {
                if (this.parentNode) {
                    this.parentNode.children = this.parentNode.children.filter(c => c !== this);
                }
                if (this.id) elements.delete(this.id);
            },
            querySelectorAll: () => []
        };
        return el;
    };

    let currentTrack = {};
    let subsOn = false;
    const videoEl = {
        currentTime: 4.5,
        paused: false,
        listeners: {},
        addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { this.listeners[ev] = (this.listeners[ev] || []).filter(f => f !== fn); }
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 1000,
        children: [],
        loadModule: () => {},
        isSubtitlesOn: () => subsOn,
        getVideoData: () => ({ video_id: 'gSGe94zTyF4' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            if (sel === '.ytp-subtitles-button') return { getAttribute: () => String(subsOn) };
            return null;
        },
        querySelectorAll: sel => {
            if (sel.includes('.ytp-caption-segment')) return [];
            return [];
        },
        appendChild(el) {
            this.children.push(el);
            el.parentNode = this;
            if (el.id) elements.set(el.id, el);
            return el;
        },
        getOption: (mod, key) => {
            if (key === 'tracklist') {
                return [{ languageCode: 'en', kind: 'asr', vss_id: 'a.en', is_translateable: true, displayName: 'English' }];
            }
            if (key === 'track') return currentTrack;
            return null;
        },
        setOption: (mod, key, val) => {
            if (key === 'track') {
                currentTrack = structuredClone(val);
                subsOn = Boolean(val?.languageCode);
            }
        },
        getPlayerResponse: () => ({
            videoDetails: { videoId: 'gSGe94zTyF4' },
            captions: {
                playerCaptionsTracklistRenderer: {
                    captionTracks: [{ languageCode: 'en', kind: 'asr', vssId: 'a.en', isTranslatable: true }],
                    translationLanguages: [{ languageCode: 'es', languageName: { simpleText: 'Español' } }]
                }
            }
        })
    };

    const fakeDoc = {
        createElement: createEl,
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=gSGe94zTyF4', search: '?v=gSGe94zTyF4', pathname: '/watch' },
        ytcfg: {
            get: k => ({
                INNERTUBE_CONTEXT: { client: { clientName: 'WEB', clientVersion: '2.20261112.10.00' } },
                INNERTUBE_CONTEXT_CLIENT_NAME: 1,
                INNERTUBE_CONTEXT_CLIENT_VERSION: '2.20261112.10.00'
            })[k]
        },
        fetch: async url => {
            const u = String(url);
            if (u.includes('/api/timedtext')) {
                return { ok: false, status: 429, text: async () => 'Too Many Requests' };
            }
            if (u.includes('/youtubei/v1/get_panel')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        items: [{
                            timelineItemViewModel: {
                                timestamp: '0:03',
                                contentItems: [{ transcriptSegmentViewModel: { simpleText: 'Hello Amy.', timestamp: '0:03' } }]
                            }
                        }]
                    })
                };
            }
            return { ok: false, status: 404, text: async () => '' };
        }
    };
    installTimedtextMonitor(fakeWin);
    // Simulate YouTube firing /api/timedtext -> 429
    await fakeWin.fetch('https://www.youtube.com/api/timedtext?v=gSGe94zTyF4&lang=en&tlang=es&fmt=json3');

    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };

    const applied = await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'gSGe94zTyF4',
        storage,
        doc: fakeDoc,
        win: fakeWin,
        scheduleFn: fn => fn(),
        fallbackWatchdogMs: 0,
        gmRequestFn: async () => ({
            status: 200,
            text: JSON.stringify({ sentences: [{ trans: 'Hola Amy.' }] })
        })
    });

    assert.equal(applied, true);
    await new Promise(r => setTimeout(r, 20));
    const box = elements.get('supratube-fallback-captions');
    assert.ok(box, 'fallback caption container must be mounted inside player');
    assert.equal(box.children[0]?.textContent, 'Hola Amy.');

    clearFallbackCaptions(fakeDoc, fakeWin);
    assert.equal(elements.get('supratube-fallback-captions'), undefined);
});

test('applySmartSubtitles skips subtitles on auto-dubbed Spanish audio and preserves user-enabled subtitles', async () => {
    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    let subsOn = false;
    const setOptionCalls = [];

    const player = {
        getVideoData: () => ({ video_id: '4Pg9rUF1Raa' }),
        loadModule: () => {},
        isSubtitlesOn: () => subsOn,
        toggleSubtitles: () => { subsOn = !subsOn; },
        getAudioTrack: () => ({
            id: 'es-US.10',
            isAutoDubbed: () => true,
            getLanguageInfo: () => ({ id: 'es-US.10', isAutoDubbed: true })
        }),
        getAvailableAudioTracks: () => [
            { id: 'es-US.10', isAutoDubbed: () => true, getLanguageInfo: () => ({ id: 'es-US.10', isAutoDubbed: true }) },
            { id: 'en.4', isAutoDubbed: () => false, getLanguageInfo: () => ({ id: 'en.4', isAutoDubbed: false }) }
        ],
        getOption: () => undefined,
        setOption: (...args) => setOptionCalls.push(args),
        getPlayerResponse: () => ({
            captions: {
                playerCaptionsTracklistRenderer: {
                    captionTracks: [{ languageCode: 'es', kind: 'asr', vssId: 'a.es' }],
                    translationLanguages: [{ languageCode: 'es', languageName: { simpleText: 'Español' } }]
                }
            }
        })
    };

    const resOff = await applySmartSubtitles(player, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: '4Pg9rUF1Raa',
        storage,
        skipFallbackCheck: true
    });
    assert.equal(resOff, false);
    assert.equal(subsOn, false);
    assert.equal(setOptionCalls.length, 0);

    // User manually enabled subtitles on the Spanish-dubbed video: preserve them!
    subsOn = true;
    store.set('supratube_cc_auto', '0');
    const resManual = await applySmartSubtitles(player, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: '4Pg9rUF1Raa',
        storage,
        skipFallbackCheck: true
    });
    assert.equal(resManual, false);
    assert.equal(subsOn, true);

    // Script had previously auto-enabled subtitles: clean them up when Spanish dub takes effect!
    store.set('supratube_cc_auto', '1');
    const resAutoDisable = await applySmartSubtitles(player, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: '4Pg9rUF1Raa',
        storage,
        skipFallbackCheck: true
    });
    assert.equal(resAutoDisable, true);
    assert.equal(subsOn, false);
});

test('decodeHtmlEntities and parseTimedtextResponseText decode XML/JSON3/WebVTT rolling cues cleanly', () => {
    assert.equal(decodeHtmlEntities('Tom &amp;#39;Jerry&#39; &quot;OK&quot;'), 'Tom &#39;Jerry\' "OK"');
    assert.equal(decodeHtmlEntities('Tom &amp;#39;Jerry&#39;', 2), 'Tom \'Jerry\'');
    assert.equal(typeof encodeBase64Bytes, 'function');
    assert.equal(typeof getTtState, 'function');
    assert.equal(typeof fetchTranscriptViaGetPanel, 'function');

    const pXml = '<timedtext><body><p t="1500" d="2200">Hola &amp; mundo</p><p t="4000" d="1000">Adiós</p></body></timedtext>';
    const fromP = parseTimedtextResponseText(pXml);
    assert.equal(fromP.length, 2);
    assert.equal(fromP[0].start, 1.5);
    assert.equal(fromP[0].end, 3.7);
    assert.equal(fromP[0].text, 'Hola & mundo');

    const vtt = [
        'WEBVTT',
        'Kind: captions',
        '',
        '00:00:01.000 --> 00:00:03.000',
        'First line',
        '',
        '00:00:03.000 --> 00:00:03.020',
        'First line',
        'Second line',
        '',
        '00:00:03.020 --> 00:00:05.500',
        'Second line'
    ].join('\n');
    const fromVtt = parseTimedtextResponseText(vtt);
    assert.deepEqual(
        fromVtt.map(c => ({ start: c.start, text: c.text })),
        [
            { start: 1, text: 'First line' },
            { start: 3, text: 'Second line' }
        ]
    );
});

test('applySmartSubtitles recovers hidden ANDROID captions when tracklist is empty and displays translated overlay with isSubtitlesOn=false', async () => {
    const elements = new Map();
    const createEl = tag => ({
        tagName: tag.toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        style: {},
        dataset: {},
        children: [],
        setAttribute(k, v) { this[k] = v; },
        getAttribute(k) { return this[k] ?? null; },
        appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
        remove() {
            if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this);
            if (this.id) elements.delete(this.id);
        },
        querySelectorAll: () => []
    });

    const videoEl = {
        currentTime: 2.0,
        paused: false,
        listeners: {},
        addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { this.listeners[ev] = (this.listeners[ev] || []).filter(f => f !== fn); }
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 1000,
        children: [],
        loadModule: () => {},
        // Simulate YouTube "Subtítulos no disponibles": player permanently reports subs OFF and empty tracks
        isSubtitlesOn: () => false,
        getVideoData: () => ({ video_id: 'tgbNymZ7vqY' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            if (sel === '.ytp-subtitles-button') return { disabled: true, getAttribute: () => 'Subtítulos no disponibles' };
            return null;
        },
        querySelectorAll: () => [],
        appendChild(el) {
            this.children.push(el);
            el.parentNode = this;
            if (el.id) elements.set(el.id, el);
            return el;
        },
        getOption: () => [],
        setOption: () => {},
        getPlayerResponse: () => ({
            videoDetails: { videoId: 'tgbNymZ7vqY', title: 'Hidden Subs Video' }
        })
    };

    const fakeDoc = {
        documentElement: { dataset: {} },
        createElement: createEl,
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=tgbNymZ7vqY', search: '?v=tgbNymZ7vqY', pathname: '/watch', origin: 'https://www.youtube.com' },
        ytcfg: {
            get: k => ({
                INNERTUBE_CONTEXT: { client: { clientName: 'WEB', clientVersion: '2.20261112.10.00' } },
                INNERTUBE_CONTEXT_CLIENT_NAME: 1,
                INNERTUBE_CONTEXT_CLIENT_VERSION: '2.20261112.10.00',
                INNERTUBE_API_KEY: 'AIzaTestKey'
            })[k]
        },
        fetch: async (url, init) => {
            const u = String(url);
            if (u.includes('/youtubei/v1/player')) {
                const body = JSON.parse(String(init?.body || '{}'));
                if (body?.context?.client?.clientName === 'ANDROID') {
                    return {
                        ok: true,
                        status: 200,
                        text: async () => JSON.stringify({
                            videoDetails: { videoId: 'tgbNymZ7vqY', title: 'Hidden Subs Video' },
                            captions: {
                                playerCaptionsTracklistRenderer: {
                                    captionTracks: [{ languageCode: 'en', kind: 'asr', baseUrl: 'https://www.youtube.com/api/timedtext?v=tgbNymZ7vqY&lang=en&x=android' }]
                                }
                            }
                        })
                    };
                }
                return { ok: true, status: 200, text: async () => '{}' };
            }
            if (u.includes('x=android')) {
                return {
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({
                        events: [{ tStartMs: 1000, dDurationMs: 4000, segs: [{ utf8: 'Why dont you come see me' }] }]
                    })
                };
            }
            return { ok: false, status: 404, text: async () => '' };
        }
    };

    try {
        const applied = await applySmartSubtitles(fakePlayer, {
            enabled: true,
            userLang: 'es',
            expectedVideoId: 'tgbNymZ7vqY',
            doc: fakeDoc,
            win: fakeWin,
            skipWhisperFallback: true,
            gmRequestFn: async url => {
                if (String(url).includes('translate.googleapis.com')) {
                    return { status: 200, text: JSON.stringify({ sentences: [{ trans: 'Por qué no vienes a verme' }] }) };
                }
                return { status: 404, text: '' };
            }
        });

        assert.equal(applied, true);
        for (let w = 0; w < 20 && !elements.get('supratube-fallback-captions'); w++) {
            await new Promise(r => setTimeout(r, 15));
        }
        const box = elements.get('supratube-fallback-captions');
        assert.ok(box, 'fallback box must mount even when player.isSubtitlesOn() === false');
        assert.equal(box.children[0]?.textContent, 'Por qué no vienes a verme');
    } finally {
        clearFallbackCaptions(fakeDoc, fakeWin);
    }
    assert.equal(elements.get('supratube-fallback-captions'), undefined);
});

test('applySmartSubtitles skips Layer 1 captions when recovered ANDROID metadata shows audio matches user IP language (es)', async () => {
    const elements = new Map();
    const createEl = tag => ({
        tagName: tag.toUpperCase(),
        id: '',
        style: {},
        dataset: {},
        children: [],
        setAttribute(k, v) { this[k] = v; },
        getAttribute(k) { return this[k] ?? null; },
        appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
        remove() { if (this.id) elements.delete(this.id); },
        querySelectorAll: () => []
    });
    const fakePlayer = {
        id: 'movie_player',
        isSubtitlesOn: () => false,
        getVideoData: () => ({ video_id: 'esVid000001' }),
        querySelector: sel => (sel === 'video' ? { currentTime: 1, paused: false, addEventListener() {}, removeEventListener() {} } : null),
        querySelectorAll: () => [],
        appendChild(el) { if (el.id) elements.set(el.id, el); return el; },
        getOption: () => [],
        getPlayerResponse: () => ({ videoDetails: { videoId: 'esVid000001' } })
    };
    const fakeDoc = {
        documentElement: { dataset: {} },
        createElement: createEl,
        getElementById: id => elements.get(id) || null
    };
    let fetchedPlayer = false;
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=esVid000001', pathname: '/watch', origin: 'https://www.youtube.com' },
        ytcfg: { get: () => '' },
        fetch: async url => {
            if (String(url).includes('/youtubei/v1/player')) {
                fetchedPlayer = true;
                return {
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({
                        videoDetails: { videoId: 'esVid000001' },
                        captions: {
                            playerCaptionsTracklistRenderer: {
                                captionTracks: [{ languageCode: 'es-419', kind: 'asr', baseUrl: 'https://www.youtube.com/api/timedtext?v=esVid000001&lang=es-419' }]
                            }
                        }
                    })
                };
            }
            return { ok: false, status: 404, text: async () => '' };
        }
    };

    await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'esVid000001',
        doc: fakeDoc,
        win: fakeWin,
        skipWhisperFallback: true
    });
    await new Promise(r => setTimeout(r, 30));
    assert.equal(fetchedPlayer, true);
    assert.equal(elements.get('supratube-fallback-captions'), undefined);
});

test('applySmartSubtitles launches Layer 2 Whisper bridge on truly uncaptioned videos, renders live captions, aborts on same_language, and stops cleanly', async () => {
    const elements = new Map();
    const createEl = tag => ({
        tagName: tag.toUpperCase(),
        id: '',
        style: {},
        dataset: {},
        children: [],
        setAttribute(k, v) { this[k] = v; },
        getAttribute(k) { return this[k] ?? null; },
        appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
        remove() {
            if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this);
            if (this.id) elements.delete(this.id);
        },
        querySelectorAll: () => []
    });

    const videoEl = {
        currentTime: 2.0,
        paused: false,
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        removeAttribute(k) { delete this.attrs[k]; },
        addEventListener() {},
        removeEventListener() {}
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 1000,
        children: [],
        isSubtitlesOn: () => false,
        getVideoData: () => ({ video_id: 'noSubsVid01' }),
        querySelector: sel => (sel === 'video' ? videoEl : (sel === '#supratube-fallback-captions' ? (elements.get('supratube-fallback-captions') || null) : null)),
        querySelectorAll: () => [],
        appendChild(el) { this.children.push(el); el.parentNode = this; if (el.id) elements.set(el.id, el); return el; },
        getOption: () => [],
        getPlayerResponse: () => ({ videoDetails: { videoId: 'noSubsVid01' } })
    };

    const cmds = [];
    const listeners = {};
    const fakeDoc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1' } },
        createElement: createEl,
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    class FakeCustomEvent {
        constructor(type, init = {}) {
            this.type = type;
            this.detail = init.detail;
        }
    }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=noSubsVid01', pathname: '/watch', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        ytcfg: { get: () => '' },
        fetch: async () => ({ ok: true, status: 200, text: async () => '{}' }),
        addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) {
            if (ev.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of (listeners[ev.type] || [])) fn(ev);
        }
    };

    await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'noSubsVid01',
        doc: fakeDoc,
        win: fakeWin
    });

    await new Promise(r => setTimeout(r, 30));
    assert.ok(cmds.some(c => c.action === 'start' && c.videoId === 'noSubsVid01' && c.targetLang === 'es'));
    assert.equal(videoEl.attrs['data-supratube-whisper-target'], 'noSubsVid01');

    // Emit live Whisper caption event:
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'caption', videoId: 'noSubsVid01', mode: 'final', raw: 'Hello world.', translated: 'Hola mundo.' }
    }));
    const box = elements.get('supratube-fallback-captions');
    assert.ok(box);
    assert.equal(box.children[0]?.textContent, 'Hola mundo.');
    assert.equal(box.style.display, 'block');

    // Emit same_language event in auto mode -> aborts Whisper cleanly and hides overlay:
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'same_language', videoId: 'noSubsVid01', lang: 'es' }
    }));
    assert.ok(cmds.some(c => c.action === 'stop' && c.videoId === 'noSubsVid01'));
    assert.equal(elements.get('supratube-fallback-captions'), undefined);
});

test('fallback captions sync .ytp-subtitles-button active state, tooltip, and filled icon while active and restore on clear', async () => {
    const elements = new Map();
    const origHollowPath = 'M21.20 3.01L21 3H3Z';
    const makeAttrs = (init = {}) => {
        const map = { ...init };
        return {
            attributesMap: map,
            setAttribute(k, v) { map[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k); },
            removeAttribute(k) { delete map[k]; }
        };
    };
    const pathEl = { tagName: 'path', ...makeAttrs({ d: origHollowPath, fill: 'white' }) };
    const svgEl = {
        tagName: 'svg',
        ...makeAttrs({ viewBox: '0 0 24 24', width: '24', height: '24', 'fill-opacity': '0.3' }),
        querySelector: sel => (sel.includes('path') ? pathEl : null)
    };
    const iconWrap = {
        tagName: 'DIV',
        ...makeAttrs({ class: 'ytp-subtitles-button-icon' })
    };
    const ccListeners = {};
    const ccBtn = {
        tagName: 'BUTTON',
        disabled: true,
        style: { display: 'none' },
        dataset: {},
        ...makeAttrs({
            class: 'ytp-subtitles-button ytp-button',
            'aria-pressed': 'false',
            'aria-disabled': 'true',
            'aria-label': 'Subtítulos no disponibles',
            'data-tooltip-title': 'Subtítulos no disponibles',
            'data-title-no-tooltip': 'Subtítulos no disponibles'
        }),
        querySelector(sel) {
            if (sel === '.ytp-subtitles-button-icon') return iconWrap;
            if (sel.includes('path')) return pathEl;
            if (sel.includes('svg')) return svgEl;
            return null;
        },
        addEventListener(ev, fn) { (ccListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { ccListeners[ev] = (ccListeners[ev] || []).filter(f => f !== fn); },
        matches: () => false
    };
    const tooltipEl = { textContent: 'Subtítulos no disponibles', childNodes: [] };
    let obsCallback = null;
    let obsDisconnected = false;
    class FakeMutationObserver {
        constructor(cb) { obsCallback = cb; }
        observe() {}
        disconnect() { obsDisconnected = true; }
    }
    const createEl = tag => ({
        tagName: tag.toUpperCase(),
        id: '',
        style: {},
        dataset: {},
        children: [],
        ...makeAttrs(),
        appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
        remove() {
            if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this);
            if (this.id) elements.delete(this.id);
        },
        querySelectorAll: () => []
    });
    const headChildren = [];
    const fakeDoc = {
        head: { appendChild: el => { headChildren.push(el); if (el.id) elements.set(el.id, el); } },
        documentElement: { dataset: { supratubeWhisperBridge: '1' } },
        createElement: createEl,
        getElementById: id => elements.get(id) || null,
        querySelector: sel => {
            if (sel === '.ytp-subtitles-button') return ccBtn;
            if (sel === '.ytp-tooltip-text') return tooltipEl;
            return null;
        },
        querySelectorAll: sel => (sel === '.ytp-tooltip-text' ? [tooltipEl] : [])
    };
    const listeners = {};
    const innertubeClients = [];
    class FakeCustomEvent {
        constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
    }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=ccActiveVid1', pathname: '/watch', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        MutationObserver: FakeMutationObserver,
        ytcfg: { get: () => '' },
        fetch: async (_url, opts) => {
            try {
                const body = opts?.body ? JSON.parse(opts.body) : null;
                if (body?.context?.client?.clientName) innertubeClients.push(body.context.client.clientName);
            } catch {}
            return { ok: true, status: 200, text: async () => '{}' };
        },
        addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) { for (const fn of (listeners[ev.type] || [])) fn(ev); }
    };
    const videoEl = {
        currentTime: 1.0,
        paused: false,
        setAttribute() {},
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 1000,
        isSubtitlesOn: () => false,
        getVideoData: () => ({ video_id: 'ccActiveVid1' }),
        querySelector: sel => {
            if (sel === '.ytp-subtitles-button') return ccBtn;
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            return null;
        },
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); return el; },
        getOption: () => [],
        getPlayerResponse: () => ({ videoDetails: { videoId: 'ccActiveVid1' } })
    };

    await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'ccActiveVid1',
        doc: fakeDoc,
        win: fakeWin
    });
    await new Promise(r => setTimeout(r, 35));

    assert.equal(ccBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(ccBtn.getAttribute('data-supratube-cc-active'), '1');
    assert.equal(ccBtn.disabled, false);
    assert.equal(ccBtn.getAttribute('aria-disabled'), null);
    assert.equal(ccBtn.style.display, '');
    assert.equal(iconWrap.getAttribute('fill-opacity'), '1');
    assert.equal(svgEl.getAttribute('fill-opacity'), null);
    assert.equal(tooltipEl.textContent, 'Subtítulos IA');
    assert.match(ccBtn.getAttribute('data-tooltip-title') || '', /^Subtítulos IA \(c\)$/);
    assert.equal(ccBtn.getAttribute('data-title-no-tooltip'), 'Subtítulos IA');
    assert.notEqual(pathEl.getAttribute('d'), origHollowPath);
    assert.equal(innertubeClients.filter(c => c === 'ANDROID').length, 1);

    // Simulate YouTube fighting back to overwrite attributes + fill-opacity + hover tooltip:
    ccBtn.setAttribute('aria-pressed', 'false');
    ccBtn.setAttribute('data-tooltip-title', 'Subtítulos no disponibles');
    ccBtn.setAttribute('aria-disabled', 'true');
    iconWrap.removeAttribute('fill-opacity');
    svgEl.setAttribute('fill-opacity', '0.3');
    pathEl.setAttribute('d', origHollowPath);
    obsCallback?.([]);
    tooltipEl.textContent = 'Subtítulos no disponibles';
    for (const fn of (ccListeners.mouseenter || [])) fn();
    assert.equal(ccBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(ccBtn.getAttribute('data-tooltip-title'), 'Subtítulos IA (c)');
    assert.equal(ccBtn.getAttribute('aria-disabled'), null);
    assert.equal(iconWrap.getAttribute('fill-opacity'), '1');
    assert.equal(svgEl.getAttribute('fill-opacity'), null);
    assert.equal(tooltipEl.textContent, 'Subtítulos IA');
    assert.notEqual(pathEl.getAttribute('d'), origHollowPath);

    clearFallbackCaptions(fakeDoc, fakeWin);
    assert.equal(obsDisconnected, true);
    assert.equal(ccBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(ccBtn.getAttribute('data-supratube-cc-active'), null);
    assert.equal(ccBtn.getAttribute('aria-disabled'), 'true');
    assert.equal(ccBtn.disabled, true);
    assert.equal(ccBtn.style.display, 'none');
    assert.equal(ccBtn.getAttribute('data-tooltip-title'), 'Subtítulos no disponibles');
    assert.equal(iconWrap.getAttribute('fill-opacity'), null);
    assert.equal(svgEl.getAttribute('fill-opacity'), '0.3');
    assert.equal(pathEl.getAttribute('d'), origHollowPath);
});

test('whisper waiting_play keeps CC button active on paused video and content.js does not fail while paused', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const vm = await import('node:vm');

    const ccBtn = {
        disabled: true,
        style: { display: 'none' },
        _attrs: {
            'aria-pressed': 'false',
            'aria-disabled': 'true',
            'data-tooltip-title': 'Subtítulos no disponibles'
        },
        getAttribute(k) { return this._attrs[k] ?? null; },
        setAttribute(k, v) { this._attrs[k] = String(v); },
        hasAttribute(k) { return k in this._attrs; },
        removeAttribute(k) { delete this._attrs[k]; },
        matches: () => false,
        querySelector: () => null
    };
    const listeners = {};
    const elements = new Map();
    const createEl = () => ({ style: {}, children: [], setAttribute() {}, appendChild(c) { this.children.push(c); return c; }, remove() {} });
    const fakeDoc = {
        head: { appendChild(el) { if (el.id) elements.set(el.id, el); } },
        documentElement: { dataset: { supratubeWhisperBridge: '1' } },
        createElement: createEl,
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === '.ytp-subtitles-button' ? ccBtn : null),
        querySelectorAll: () => []
    };
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=pausedVid01', pathname: '/watch', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        ytcfg: { get: () => '' },
        fetch: async () => ({ ok: true, status: 200, text: async () => '{}' }),
        addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) { for (const fn of (listeners[ev.type] || [])) fn(ev); }
    };
    const videoEl = {
        currentTime: 0,
        paused: true,
        readyState: 0,
        setAttribute() {},
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 960,
        isSubtitlesOn: () => false,
        getVideoData: () => ({ video_id: 'pausedVid01' }),
        querySelector: sel => {
            if (sel === '.ytp-subtitles-button') return ccBtn;
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            return null;
        },
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); return el; },
        getOption: () => [],
        getPlayerResponse: () => ({ videoDetails: { videoId: 'pausedVid01' } })
    };

    await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'pausedVid01',
        doc: fakeDoc,
        win: fakeWin
    });
    await new Promise(r => setTimeout(r, 35));

    // Dispatch waiting_play -> CC MUST stay active!
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'waiting_play', videoId: 'pausedVid01' } }));
    assert.equal(ccBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(ccBtn.getAttribute('data-supratube-cc-active'), '1');

    // Verify content.js responds to SUPRATUBE_PING and emits waiting_play (not error) while video is paused with 0 audio tracks
    const csCode = fs.readFileSync(new URL('../content.js', import.meta.url), 'utf8');
    const cListeners = {};
    const cEvents = [];
    const vidListeners = {};
    let tracksNow = [];
    const pausedDomVideo = {
        isConnected: true,
        paused: true,
        ended: false,
        readyState: 0,
        captureStream: () => ({ getAudioTracks: () => tracksNow }),
        addEventListener(ev, fn) { (vidListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { vidListeners[ev] = (vidListeners[ev] || []).filter(f => f !== fn); }
    };
    let onMsgHandler = null;
    const runtimeSent = [];
    const cWin = {
        document: {
            documentElement: { dataset: {} },
            querySelector: () => pausedDomVideo
        },
        addEventListener(ev, fn) { (cListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { cListeners[ev] = (cListeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) {
            cEvents.push(ev.detail);
            for (const fn of (cListeners[ev.type] || [])) fn(ev);
        }
    };
    cWin.top = cWin.self = cWin;
    vm.runInNewContext(csCode, {
        window: cWin,
        document: cWin.document,
        CustomEvent: FakeCustomEvent,
        WeakMap,
        chrome: {
            runtime: {
                id: 'ext1',
                lastError: null,
                onMessage: { addListener: fn => { onMsgHandler = fn; } },
                sendMessage: (msg, cb) => { runtimeSent.push(msg); cb?.({ ok: true }); }
            },
            storage: {
                local: { get: (_k, cb) => cb?.({}) },
                onChanged: { addListener() {} }
            }
        },
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval
    });

    let pingReply = null;
    onMsgHandler?.({ action: 'SUPRATUBE_PING' }, {}, res => { pingReply = res; });
    assert.equal(pingReply?.ok, true);

    cWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-cmd', { detail: { action: 'start', videoId: 'pausedVid01', targetLang: 'es' } }));
    await new Promise(r => setTimeout(r, 30));
    assert.equal(cEvents.some(e => e?.kind === 'waiting_play' && e.videoId === 'pausedVid01'), true);
    assert.equal(cEvents.some(e => e?.kind === 'error'), false);

    // Stop cleanly so timers inside paused waiter clean up
    cWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-cmd', { detail: { action: 'stop', videoId: 'pausedVid01' } }));
});

test('main bundle preserves active CC fallback across same-video yt-page-data-updated and clears on video change', async () => {
    const fs = await import('node:fs');
    const vm = await import('node:vm');
    const { compileBundle } = await import('../tools/build-bundle.mjs');
    const { ORDEN_MODULOS } = await import('../modules/config.js');

    const mods = {};
    for (const m of ORDEN_MODULOS) {
        mods[m] = fs.readFileSync(new URL(`../modules/${m}`, import.meta.url), 'utf8');
    }
    const bundleCode = compileBundle(mods);

    const makeAttrs = (init = {}) => {
        const map = { ...init };
        return {
            setAttribute(k, v) { map[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k); },
            removeAttribute(k) { delete map[k]; }
        };
    };
    const ccBtn = {
        tagName: 'BUTTON',
        disabled: true,
        style: {},
        ...makeAttrs({ 'aria-pressed': 'false', 'aria-disabled': 'true', 'data-tooltip-title': 'Subtítulos no disponibles' }),
        querySelector: () => null,
        addEventListener() {},
        removeEventListener() {},
        matches: () => false
    };
    const videoEl = {
        isConnected: true,
        paused: false,
        currentTime: 0,
        duration: 60,
        setAttribute() {},
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    };
    let currentVid = 'sameVid0001';
    const playerEl = {
        id: 'movie_player',
        isConnected: true,
        clientWidth: 900,
        classList: { contains: () => false },
        isSubtitlesOn: () => false,
        getVideoData: () => ({ video_id: currentVid }),
        getOption: () => [],
        getPlayerResponse: () => ({ videoDetails: { videoId: currentVid } }),
        querySelector(sel) {
            if (sel === 'video') return videoEl;
            if (sel === '.ytp-subtitles-button') return ccBtn;
            return null;
        },
        querySelectorAll: () => [],
        appendChild() {}
    };
    const elements = new Map();
    const fakeDoc = {
        readyState: 'complete',
        cookie: 'supratube_geo_lang=es',
        head: { appendChild: el => { if (el.id) elements.set(el.id, el); } },
        body: { appendChild() {}, querySelectorAll: () => [] },
        documentElement: { dataset: { supratubeWhisperBridge: '1', supratubeSettings: JSON.stringify({ autoSubtitles: true }) } },
        createElement: tag => ({ tagName: tag.toUpperCase(), style: {}, children: [], ...makeAttrs(), appendChild(c) { this.children.push(c); return c; }, remove() {} }),
        getElementById: id => elements.get(id) || (id === 'movie_player' ? playerEl : null),
        querySelector(sel) {
            if (sel === '#movie_player') return playerEl;
            if (sel === 'video') return videoEl;
            if (sel === '.ytp-subtitles-button') return ccBtn;
            return null;
        },
        querySelectorAll: () => [],
        addEventListener() {},
        removeEventListener() {}
    };
    const winListeners = {};
    const whisperCmds = [];
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=sameVid0001', pathname: '/watch', search: '?v=sameVid0001', origin: 'https://www.youtube.com' },
        navigator: { language: 'es-ES' },
        CustomEvent: FakeCustomEvent,
        ytcfg: { get: () => '' },
        fetch: async () => ({ ok: true, status: 200, text: async () => '{}' }),
        addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
        removeEventListener() {},
        dispatchEvent(ev) {
            if (ev.type === 'supratube-whisper-cmd') whisperCmds.push(ev.detail);
            for (const fn of (winListeners[ev.type] || [])) fn(ev);
        },
        requestAnimationFrame: () => 0,
        cancelAnimationFrame: () => {}
    };
    fakeWin.window = fakeWin;
    fakeWin.document = fakeDoc;

    vm.runInNewContext(bundleCode, {
        window: fakeWin,
        document: fakeDoc,
        location: fakeWin.location,
        navigator: fakeWin.navigator,
        CustomEvent: FakeCustomEvent,
        requestAnimationFrame: fakeWin.requestAnimationFrame,
        cancelAnimationFrame: fakeWin.cancelAnimationFrame,
        fetch: fakeWin.fetch,
        URL,
        URLSearchParams,
        TextEncoder,
        Blob: class {},
        MutationObserver: class { observe() {} disconnect() {} },
        AbortController: class { constructor() { this.signal = {}; } abort() {} },
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval
    });

    try {
        await new Promise(r => setTimeout(r, 1000));
        assert.equal(ccBtn.getAttribute('aria-pressed'), 'true');
        assert.equal(whisperCmds.filter(c => c.action === 'start' && c.videoId === 'sameVid0001').length, 1);

        // Same-video yt-page-data-updated must NOT stop Whisper or reset CC button
        for (const fn of (winListeners['yt-page-data-updated'] || [])) fn({});
        await new Promise(r => setTimeout(r, 450));
        assert.equal(ccBtn.getAttribute('aria-pressed'), 'true');
        assert.equal(whisperCmds.filter(c => c.action === 'stop').length, 0);

        // Navigating to a different video clears previous Whisper/CC cleanly
        currentVid = 'otherVid002';
        fakeWin.location.href = 'https://www.youtube.com/watch?v=otherVid002';
        fakeWin.location.search = '?v=otherVid002';
        for (const fn of (winListeners['yt-navigate-finish'] || [])) fn({});
        const waitStart = Date.now();
        while (!whisperCmds.some(c => c.action === 'stop' && c.videoId === 'sameVid0001') && Date.now() - waitStart < 1500) {
            await new Promise(r => setTimeout(r, 30));
        }
        assert.ok(whisperCmds.some(c => c.action === 'stop' && c.videoId === 'sameVid0001'));
    } finally {
        fakeWin.__supratubeTeardown?.();
    }
});

test('Shorts subtitles use larger readable font size for both native CSS and fallback overlay', async () => {
    const elements = new Map();
    const spanEl = { style: {}, setAttribute() {} };
    const boxEl = {
        id: '',
        style: {},
        children: [spanEl],
        setAttribute() {},
        appendChild(c) { this.children[0] = c; return c; },
        remove() { elements.delete(this.id); }
    };
    const headChildren = [];
    const fakeDoc = {
        head: { appendChild: el => { headChildren.push(el); if (el.id) elements.set(el.id, el); } },
        documentElement: { dataset: { supratubeWhisperBridge: '1' } },
        createElement: () => ({ id: '', style: {}, children: [], textContent: '', setAttribute() {}, appendChild(c) { this.children.push(c); return c; }, remove() {} }),
        getElementById: id => elements.get(id) || (id === 'supratube-fallback-captions' ? null : null),
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const listeners = {};
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/shorts/shortBigTxt', pathname: '/shorts/shortBigTxt', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        ytcfg: { get: () => '' },
        fetch: async () => ({ ok: true, status: 200, text: async () => '{}' }),
        addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
        removeEventListener() {},
        dispatchEvent(ev) { for (const fn of (listeners[ev.type] || [])) fn(ev); }
    };
    const fakePlayer = {
        id: 'shorts-player',
        clientWidth: 342,
        isSubtitlesOn: () => false,
        getVideoData: () => ({ video_id: 'shortBigTxt' }),
        querySelector: sel => {
            if (sel === 'video') return { currentTime: 0, paused: false, setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {} };
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            return null;
        },
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); boxEl.style = el.style; boxEl.children = el.children; return el; },
        getOption: () => [],
        getPlayerResponse: () => ({ videoDetails: { videoId: 'shortBigTxt' } })
    };

    await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'shortBigTxt',
        doc: fakeDoc,
        win: fakeWin
    });
    await new Promise(r => setTimeout(r, 35));

    const shortsStyle = elements.get('supratube-shorts-caption-style');
    assert.ok(shortsStyle, 'injects supratube-shorts-caption-style');
    assert.match(shortsStyle.textContent, /#shorts-player \.ytp-caption-segment/);
    assert.match(shortsStyle.textContent, /font-size:\s*clamp\(18px/);
    assert.match(shortsStyle.textContent, /left:\s*50%\s*!important/);
    assert.match(shortsStyle.textContent, /transform:\s*translateX\(-50%\)\s*!important/);

    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'caption', videoId: 'shortBigTxt', mode: 'final', translated: 'Subtítulo grande en Shorts' }
    }));
    const fb = elements.get('supratube-fallback-captions');
    assert.ok(fb);
    assert.equal(fb.style.width, '92%');
    assert.equal(fb.style.left, '4%');
    assert.equal(fb.style.transform, 'none');
    const px = parseInt(fb.children[0].style.fontSize, 10);
    assert.ok(px >= 16 && px <= 20, `expected Shorts fallback font between 16px and 20px, got ${px}`);
    clearFallbackCaptions(fakeDoc, fakeWin);
});

test('IA caption button mounts beside native CC button, toggles manual forced Whisper (ignoring same_language), and syncs icon state', async () => {
    const fs = await import('node:fs');
    const vm = await import('node:vm');
    const makeAttrs = (init = {}) => {
        const map = { ...init };
        return {
            _attrs: map,
            setAttribute(k, v) { map[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k); },
            removeAttribute(k) { delete map[k]; }
        };
    };
    const elements = new Map();
    const createMockNode = (tag) => {
        const listeners = {};
        const node = {
            tagName: String(tag).toUpperCase(),
            id: '',
            className: '',
            type: '',
            style: {},
            children: [],
            parentElement: null,
            ...makeAttrs(),
            get nextSibling() {
                if (!this.parentElement) return null;
                const i = this.parentElement.children.indexOf(this);
                return i >= 0 ? (this.parentElement.children[i + 1] || null) : null;
            },
            appendChild(child) {
                child.parentElement = this;
                this.children.push(child);
                if (child.id) elements.set(child.id, child);
                return child;
            },
            insertBefore(child, ref) {
                child.parentElement = this;
                this.children = this.children.filter(c => c !== child);
                if (ref) {
                    const idx = this.children.indexOf(ref);
                    if (idx >= 0) this.children.splice(idx, 0, child);
                    else this.children.push(child);
                } else {
                    this.children.push(child);
                }
                if (child.id) elements.set(child.id, child);
                return child;
            },
            replaceChildren() { this.children = []; },
            remove() {
                if (this.parentElement) {
                    this.parentElement.children = this.parentElement.children.filter(c => c !== this);
                }
                if (this.id) elements.delete(this.id);
            },
            querySelector(sel) {
                const match = el => {
                    if (sel.startsWith('#') && el.id === sel.slice(1)) return true;
                    if (sel.startsWith('.') && String(el.className || '').split(/\s+/).includes(sel.slice(1))) return true;
                    if (el.tagName?.toLowerCase() === sel.toLowerCase()) return true;
                    return false;
                };
                for (const c of this.children) {
                    if (match(c)) return c;
                    const found = c.querySelector?.(sel);
                    if (found) return found;
                }
                return null;
            },
            querySelectorAll(sel) {
                const out = [];
                const walk = root => {
                    for (const c of (root.children || [])) {
                        if (
                            (sel.includes('#') && c.id === sel.match(/#([^\s,]+)/)?.[1]) ||
                            (sel.includes('.') && String(c.className || '').split(/\s+/).some(cls => sel.includes(`.${cls}`)))
                        ) {
                            out.push(c);
                        }
                        walk(c);
                    }
                };
                walk(this);
                return out;
            },
            addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
            removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); },
            click() {
                for (const fn of (listeners.click || [])) fn({ preventDefault() {}, stopPropagation() {} });
            }
        };
        return node;
    };

    const controlsRoot = createMockNode('div');
    controlsRoot.className = 'ytp-right-controls';
    const leftGroup = createMockNode('div');
    leftGroup.className = 'ytp-right-controls-left';
    const ccBtn = createMockNode('button');
    ccBtn.className = 'ytp-subtitles-button ytp-button';
    ccBtn.disabled = true;
    ccBtn.setAttribute('aria-pressed', 'false');
    ccBtn.closest = sel => (sel === '.ytp-right-controls' ? controlsRoot : null);
    const settingsBtn = createMockNode('button');
    settingsBtn.className = 'ytp-settings-button ytp-button';
    leftGroup.appendChild(ccBtn);
    controlsRoot.appendChild(leftGroup);
    controlsRoot.appendChild(settingsBtn);

    const fakeDoc = {
        head: createMockNode('head'),
        documentElement: { dataset: { supratubeWhisperBridge: '1' } },
        createElement: tag => createMockNode(tag),
        createElementNS: (_ns, tag) => createMockNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: sel => controlsRoot.querySelector(sel) || elements.get(sel.replace(/^#/, '')) || null,
        querySelectorAll: sel => controlsRoot.querySelectorAll(sel)
    };
    const listeners = {};
    const cmds = [];
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=fEt2anArPb4', pathname: '/watch', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) {
            if (ev.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of (listeners[ev.type] || [])) fn(ev);
        }
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 960,
        getVideoData: () => ({ video_id: 'fEt2anArPb4' }),
        querySelector: sel => {
            if (sel === 'video') return { currentTime: 2, paused: false, setAttribute() {}, removeAttribute() {} };
            if (sel === '.ytp-subtitles-button') return ccBtn;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            return null;
        },
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); return el; }
    };

    const iaBtn = ensureAiSubtitleButton({
        player: fakePlayer,
        doc: fakeDoc,
        win: fakeWin,
        enabled: true,
        onToggle: () => startManualAiCaptions({ player: fakePlayer, videoId: 'fEt2anArPb4', userLang: 'es', doc: fakeDoc, win: fakeWin })
    });
    assert.ok(iaBtn);
    assert.equal(ccBtn.nextSibling, iaBtn);
    assert.equal(iaBtn.getAttribute('data-active'), '0');
    assert.equal(iaBtn.querySelector('svg')?.getAttribute('data-ia-mode'), '0');

    // Calling ensureAiSubtitleButton again must not duplicate the button
    const iaBtn2 = ensureAiSubtitleButton({ player: fakePlayer, doc: fakeDoc, win: fakeWin, enabled: true });
    assert.equal(iaBtn2, iaBtn);
    assert.equal(leftGroup.children.length, 2);

    // Click IA button -> immediately starts forced Whisper session with backward-compatible '-es', lights up [IA], and keeps normal [CC] off
    ccBtn.setAttribute('aria-pressed', 'true');
    iaBtn.click();
    assert.equal(iaBtn.getAttribute('data-active'), '1');
    assert.equal(iaBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(iaBtn.querySelector('svg')?.getAttribute('data-ia-mode'), '1');
    assert.equal(ccBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(ccBtn.getAttribute('data-supratube-cc-active'), null);
    assert.ok(cmds.some(c => c.action === 'start' && c.videoId === 'fEt2anArPb4' && c.targetLang === '-es' && c.manualForce === true));
    assert.equal(elements.get('supratube-ai-corner-box')?.children[0]?.textContent, 'Español (generado automáticamente)\nHaz clic en ⚙ para acceder a la configuración.');

    // same_language event MUST NOT kill manual forced Whisper session
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'same_language', videoId: 'fEt2anArPb4', lang: 'es' }
    }));
    assert.equal(iaBtn.getAttribute('data-active'), '1');
    assert.equal(cmds.some(c => c.action === 'stop'), false);

    // Clicking again stops Whisper & restores inactive outline IA icon
    iaBtn.click();
    assert.equal(iaBtn.getAttribute('data-active'), '0');
    assert.equal(iaBtn.querySelector('svg')?.getAttribute('data-ia-mode'), '0');
    assert.ok(cmds.some(c => c.action === 'stop' && c.videoId === 'fEt2anArPb4'));

    // Auto-started non-forced session gets upgraded to manualForce: true with immediate banner on [IA] click (NOT killed!)
    cmds.length = 0;
    fakePlayer.isSubtitlesOn = () => false;
    fakePlayer.getOption = () => [];
    fakePlayer.getPlayerResponse = () => ({ videoDetails: { videoId: 'fEt2anArPb4' } });
    fakeWin.ytcfg = { get: () => '' };
    fakeWin.fetch = async () => ({ ok: true, status: 200, text: async () => '{}' });
    await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'fEt2anArPb4',
        doc: fakeDoc,
        win: fakeWin
    });
    await new Promise(r => setTimeout(r, 35));
    assert.equal(cmds.filter(c => c.action === 'start' && c.manualForce === false).length, 1);
    assert.equal(iaBtn.getAttribute('data-active'), '1');

    iaBtn.click();
    assert.equal(iaBtn.getAttribute('data-active'), '1');
    assert.ok(cmds.some(c => c.action === 'start' && c.targetLang === '-es' && c.manualForce === true));
    assert.equal(cmds.some(c => c.action === 'stop'), false);
    assert.equal(elements.get('supratube-ai-corner-box')?.children[0]?.textContent, 'Español (generado automáticamente)\nHaz clic en ⚙ para acceder a la configuración.');

    // Displaced background tab preempted event turns off [IA] button cleanly
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'preempted', videoId: 'fEt2anArPb4' }
    }));
    assert.equal(iaBtn.getAttribute('data-active'), '0');

    removeAiSubtitleButtons(fakeDoc);
    assert.equal(leftGroup.children.length, 1);

    // Also verify content.js does not block SUPRATUBE_WHISPER_START when AudioContext.resume() stays pending
    const csCode = fs.readFileSync(new URL('../content.js', import.meta.url), 'utf8');
    const sent = [];
    const domVideo = {
        isConnected: true,
        paused: false,
        ended: false,
        captureStream: () => ({ getAudioTracks: () => [{ kind: 'audio' }] }),
        addEventListener() {}
    };
    const cListeners = {};
    const cWin = {
        document: { documentElement: { dataset: {} }, querySelector: () => domVideo },
        addEventListener(ev, fn) { (cListeners[ev] ||= []).push(fn); },
        dispatchEvent() {}
    };
    cWin.AudioContext = class {
        constructor() { this.state = 'suspended'; this.destination = {}; }
        resume() { return new Promise(() => {}); }
        createMediaStreamSource() { return { connect() {} }; }
        createScriptProcessor() { return { connect() {}, disconnect() {}, onaudioprocess: null }; }
        createGain() { return { gain: { value: 0 }, connect() {} }; }
    };
    cWin.top = cWin.self = cWin;
    vm.runInNewContext(csCode, {
        window: cWin,
        document: cWin.document,
        AudioContext: cWin.AudioContext,
        MediaStream: class { constructor(t) { this.tracks = t; } },
        Float32Array,
        CustomEvent: FakeCustomEvent,
        WeakMap,
        chrome: {
            runtime: {
                id: 'ext1',
                lastError: null,
                onMessage: { addListener() {} },
                sendMessage: (msg, cb) => { sent.push(msg); cb?.({ ok: true }); }
            },
            storage: { local: { get: (_k, cb) => cb?.({}) }, onChanged: { addListener() {} } }
        },
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval
    });
    for (const fn of (cListeners['supratube-whisper-cmd'] || [])) {
        fn({ detail: { action: 'start', videoId: 'fEt2anArPb4', targetLang: '-es', spokenLang: 'en', manualForce: true } });
    }
    await new Promise(r => setTimeout(r, 30));
    assert.ok(sent.some(m => m.action === 'SUPRATUBE_WHISPER_START' && m.videoId === 'fEt2anArPb4' && m.targetLang === '-es' && m.spokenLang === 'en' && m.manualForce === true));
});

test('manual [IA] survives in-flight auto fallback, keeps paused readiness banner, and translates foreign legacy captions on the fly', async () => {
    const { LanguageVoter } = await import('../offscreen-src/whisper-utils.js');
    const elements = new Map();
    const vidListeners = {};
    const videoEl = {
        currentTime: 3,
        paused: true,
        setAttribute() {},
        removeAttribute() {},
        addEventListener(ev, fn) { (vidListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { vidListeners[ev] = (vidListeners[ev] || []).filter(f => f !== fn); }
    };
    const makeAttrs = (init = {}) => {
        const map = { ...init };
        return {
            setAttribute(k, v) { map[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k); },
            removeAttribute(k) { delete map[k]; }
        };
    };
    const createNode = tag => {
        const listeners = {};
        return {
            tagName: String(tag).toUpperCase(),
            id: '',
            className: '',
            style: {},
            children: [],
            parentElement: null,
            ...makeAttrs(),
            appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
            insertBefore(c) { return this.appendChild(c); },
            replaceChildren() { this.children = []; },
            remove() { if (this.id) elements.delete(this.id); },
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
            removeEventListener() {},
            click() { for (const fn of (listeners.click || [])) fn({ preventDefault() {}, stopPropagation() {} }); }
        };
    };

    const controlsRoot = createNode('div');
    controlsRoot.className = 'ytp-right-controls';
    const ccBtn = createNode('button');
    ccBtn.className = 'ytp-subtitles-button ytp-button';
    ccBtn.closest = () => controlsRoot;
    controlsRoot.appendChild(ccBtn);

    const fakeDoc = {
        head: createNode('head'),
        documentElement: { dataset: { supratubeWhisperBridge: '1' } },
        createElement: tag => createNode(tag),
        createElementNS: (_ns, tag) => createNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === '.ytp-subtitles-button' ? ccBtn : null),
        querySelectorAll: () => []
    };

    let releaseInnertube = null;
    const winListeners = {};
    const cmds = [];
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=fEt2anArPb4', pathname: '/watch', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        ytcfg: { get: () => '' },
        fetch: async url => {
            if (String(url).includes('/youtubei/v1/player')) {
                await new Promise(r => { releaseInnertube = r; });
                return {
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({
                        videoDetails: { videoId: 'fEt2anArPb4', defaultAudioLanguage: 'es' },
                        streamingData: { adaptiveFormats: [{ audioTrack: { id: 'es.4', audioIsDefault: true } }] }
                    })
                };
            }
            return { ok: true, status: 200, text: async () => '{}' };
        },
        addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { winListeners[ev] = (winListeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) {
            if (ev.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of (winListeners[ev.type] || [])) fn(ev);
        }
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 960,
        isSubtitlesOn: () => false,
        getOption: () => [],
        getPlayerResponse: () => ({ videoDetails: { videoId: 'fEt2anArPb4' } }),
        getVideoData: () => ({ video_id: 'fEt2anArPb4' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '.ytp-subtitles-button') return ccBtn;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            return null;
        },
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); return el; }
    };

    const translateRequests = [];
    const mockRequestFn = async url => {
        translateRequests.push(url);
        return {
            status: 200,
            text: JSON.stringify({ sentences: [{ trans: 'Soy Iron Man.' }] })
        };
    };

    const iaBtn = ensureAiSubtitleButton({
        player: fakePlayer,
        doc: fakeDoc,
        win: fakeWin,
        enabled: true,
        onToggle: () => startManualAiCaptions({
            player: fakePlayer,
            videoId: 'fEt2anArPb4',
            userLang: 'es',
            doc: fakeDoc,
            win: fakeWin,
            requestFn: mockRequestFn
        })
    });

    // Start auto applySmartSubtitles (leaves obtainRawSegmentsForVideo in flight)
    await applySmartSubtitles(fakePlayer, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'fEt2anArPb4',
        doc: fakeDoc,
        win: fakeWin
    });

    // User clicks [IA] while paused and while auto obtainRawSegmentsForVideo is still in flight
    iaBtn.click();
    const box = elements.get('supratube-fallback-captions');
    const cornerBox = elements.get('supratube-ai-corner-box');
    assert.equal(cornerBox?.style.top, '7.5%');
    assert.equal(cornerBox?.style.left, '5.5%');
    assert.equal(cornerBox?.children[0]?.textContent, 'Español (generado automáticamente)\nSubtítulos IA listos (reproduce el video)');
    assert.equal(cornerBox?.style.display, 'block');
    assert.equal(box?.style.display, 'none');

    // waiting_play keeps corner banner visible in manual mode
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'waiting_play', videoId: 'fEt2anArPb4' }
    }));
    assert.equal(cornerBox?.children[0]?.textContent, 'Español (generado automáticamente)\nSubtítulos IA listos (reproduce el video)');
    assert.equal(cornerBox?.style.display, 'block');

    // Resolve delayed Innertube call returning audioLanguage='es' & no captions -> MUST NOT kill manual [IA]!
    releaseInnertube?.();
    await new Promise(r => setTimeout(r, 40));
    assert.equal(iaBtn.getAttribute('data-active'), '1');
    assert.equal(cmds.some(c => c.action === 'stop'), false);

    // Simulate legacy v1.0.9 worker checking LanguageVoter without manualForce on Spanish video:
    const startCmd = cmds.find(c => c.action === 'start');
    assert.equal(startCmd?.targetLang, '-es');
    const legacyVoter = new LanguageVoter();
    legacyVoter.observe({ lang: 'es', conf: 0.9, ts: 1 });
    legacyVoter.observe({ lang: 'es', conf: 0.9, ts: 2 });
    assert.equal(legacyVoter.shouldAbortForSameLanguage(startCmd.targetLang), false);

    // Pressing play transitions corner banner to settings hint just like traditional YouTube captions
    videoEl.paused = false;
    for (const fn of (vidListeners.play || [])) fn();
    assert.equal(cornerBox?.children[0]?.textContent, 'Español (generado automáticamente)\nHaz clic en ⚙ para acceder a la configuración.');

    // Legacy v1.0.9 worker failing to translate foreign speech ('en' -> same raw text) translates immediately BEFORE rendering:
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'caption', videoId: 'fEt2anArPb4', mode: 'final', lang: 'en', raw: 'I am Iron Man.', translated: 'I am Iron Man.' }
    }));
    assert.notEqual(box?.children[0]?.textContent, 'I am Iron Man.');
    await new Promise(r => setTimeout(r, 30));
    assert.ok(translateRequests.some(u => u.includes('translate.googleapis.com')));
    assert.equal(box?.children[0]?.textContent, 'Soy Iron Man.');
    assert.equal(box?.style.left, '8%');
    assert.equal(box?.style.width, '84%');
    assert.equal(box?.style.bottom, '9.5%');
    assert.equal(box?.style.transform, 'none');
    assert.equal(box?.style.textAlign, 'center');
    assert.equal(box?.children[0]?.style.display, 'inline-block');
    assert.equal(box?.children[0]?.children?.[0]?.style.display, 'block');
    assert.equal(box?.children[0]?.children?.[0]?.style.background, 'transparent');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.display, 'inline');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.boxDecorationBreak, 'clone');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.WebkitBoxDecorationBreak, 'clone');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.lineHeight, '1.32');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.padding, '0.06em 0.32em');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.borderRadius, '0px');

    clearFallbackCaptions(fakeDoc, fakeWin);
});

test('manual [IA] recovers automatically from offscreen unavailable via in-page PCM16 capture and maximus-bridge-stt', async () => {
    const elements = new Map();
    let capturedProc = null;
    const videoEl = {
        currentTime: 4,
        paused: false,
        ended: false,
        muted: false,
        volume: 1,
        setAttribute() {},
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {},
        captureStream: () => ({ getAudioTracks: () => [{ kind: 'audio', readyState: 'live' }] })
    };
    const makeAttrs = (init = {}) => {
        const map = { ...init };
        return {
            setAttribute(k, v) { map[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k); },
            removeAttribute(k) { delete map[k]; }
        };
    };
    const createNode = tag => {
        const listeners = {};
        return {
            tagName: String(tag).toUpperCase(),
            id: '',
            className: '',
            style: {},
            children: [],
            parentElement: null,
            ...makeAttrs(),
            appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
            insertBefore(c) { return this.appendChild(c); },
            replaceChildren() { this.children = []; },
            remove() { if (this.id) elements.delete(this.id); },
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
            removeEventListener() {},
            click() { for (const fn of (listeners.click || [])) fn({ preventDefault() {}, stopPropagation() {} }); }
        };
    };

    const controlsRoot = createNode('div');
    controlsRoot.className = 'ytp-right-controls';
    const ccBtn = createNode('button');
    ccBtn.className = 'ytp-subtitles-button ytp-button';
    ccBtn.closest = () => controlsRoot;
    controlsRoot.appendChild(ccBtn);

    const fakeDoc = {
        head: createNode('head'),
        documentElement: { dataset: { supratubeWhisperBridge: '1', maximusBridge: '1' } },
        createElement: tag => createNode(tag),
        createElementNS: (_ns, tag) => createNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === '.ytp-subtitles-button' ? ccBtn : null),
        querySelectorAll: () => []
    };

    const winListeners = {};
    const sttBridgeReqs = [];
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/watch?v=fEt2anArPb4', pathname: '/watch', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        MediaStream: class { constructor(t) { this.tracks = t; } },
        AudioContext: class {
            constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
            createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
            createScriptProcessor() {
                capturedProc = { connect() {}, disconnect() {}, onaudioprocess: null };
                return capturedProc;
            }
            createGain() { return { gain: { value: 0 }, connect() {} }; }
        },
        addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { winListeners[ev] = (winListeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) {
            if (ev.type === 'maximus-bridge-stt' && ev.detail?.requestId) {
                sttBridgeReqs.push(ev.detail);
                fakeWin.dispatchEvent(new FakeCustomEvent(`maximus-bridge-stt-res-${ev.detail.requestId}`, {
                    detail: { ok: true, text: 'Escucha la voz de tu alma.' }
                }));
            }
            for (const fn of (winListeners[ev.type] || [])) fn(ev);
        }
    };
    const fakePlayer = {
        id: 'movie_player',
        clientWidth: 960,
        getVideoData: () => ({ video_id: 'fEt2anArPb4' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '.ytp-subtitles-button') return ccBtn;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            return null;
        },
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); return el; }
    };

    const iaBtn = ensureAiSubtitleButton({
        player: fakePlayer,
        doc: fakeDoc,
        win: fakeWin,
        enabled: true,
        onToggle: () => startManualAiCaptions({
            player: fakePlayer,
            videoId: 'fEt2anArPb4',
            userLang: 'es',
            doc: fakeDoc,
            win: fakeWin
        })
    });

    iaBtn.click();
    // Simulate legacy v1.0.3 Service Worker failing SUPRATUBE_WHISPER_START:
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'error', videoId: 'fEt2anArPb4', error: 'offscreen unavailable' }
    }));

    const box = elements.get('supratube-fallback-captions');
    const cornerBox = elements.get('supratube-ai-corner-box');
    assert.equal(iaBtn.getAttribute('data-active'), '1');
    assert.notEqual(box?.children[0]?.textContent, 'Subtítulos IA: offscreen unavailable');
    assert.equal(cornerBox?.children[0]?.textContent, 'Español (generado automáticamente)\nHaz clic en ⚙ para acceder a la configuración.');
    assert.ok(capturedProc && typeof capturedProc.onaudioprocess === 'function');

    // Feed 2s of speech samples (8 x 4096) followed by 0.6s of silence (3 x 4096) to flush utterance:
    const speechBuf = new Float32Array(4096);
    for (let i = 0; i < speechBuf.length; i++) speechBuf[i] = 0.08 * Math.sin(i * 0.1);
    const silenceBuf = new Float32Array(4096);
    for (let i = 0; i < 8; i++) capturedProc.onaudioprocess({ inputBuffer: { getChannelData: () => speechBuf } });
    for (let i = 0; i < 3; i++) capturedProc.onaudioprocess({ inputBuffer: { getChannelData: () => silenceBuf } });

    await new Promise(r => setTimeout(r, 30));
    assert.equal(sttBridgeReqs.length, 1);
    assert.ok(sttBridgeReqs[0].pcm16B64.length > 100);
    assert.equal(box?.children[0]?.textContent, 'Escucha la voz de tu alma.');

    iaBtn.click();
    assert.equal(iaBtn.getAttribute('data-active'), '0');
    assert.equal(capturedProc.onaudioprocess, null);
});

test('in-page STT detects English audio, translates AI captions to IP language before rendering, and hides traditional native subtitles', async () => {
    const elements = new Map();
    let capturedProc = null;
    const shownHistory = [];
    const unloadedModules = [];
    let toggleCalls = 0;

    const videoEl = {
        currentTime: 5,
        paused: false,
        ended: false,
        muted: false,
        volume: 1,
        setAttribute() {},
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {},
        captureStream: () => ({ getAudioTracks: () => [{ kind: 'audio', readyState: 'live' }] })
    };
    const makeAttrs = (init = {}) => {
        const map = { ...init };
        return {
            setAttribute(k, v) { map[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k); },
            removeAttribute(k) { delete map[k]; }
        };
    };
    const createNode = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        style: {},
        children: [],
        parentElement: null,
        ...makeAttrs(),
        set textContent(v) {
            this._txt = String(v ?? '');
            if (this.getAttribute('data-supratube-seg') === '1') shownHistory.push(this._txt);
        },
        get textContent() { return this._txt || ''; },
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        insertBefore(c) { return this.appendChild(c); },
        replaceChildren() { this.children = []; },
        remove() { if (this.id) elements.delete(this.id); },
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener() {},
        removeEventListener() {}
    });

    const fakeDoc = {
        head: createNode('head'),
        documentElement: { ...makeAttrs(), dataset: { supratubeWhisperBridge: '1', maximusBridge: '1' } },
        createElement: tag => createNode(tag),
        createElementNS: (_ns, tag) => createNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };

    const winListeners = {};
    const sttBridgeReqs = [];
    const gtxReqs = [];
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const fakeWin = {
        location: { href: 'https://www.youtube.com/shorts/KBIKtrmM80Y', pathname: '/shorts/KBIKtrmM80Y', origin: 'https://www.youtube.com' },
        CustomEvent: FakeCustomEvent,
        MediaStream: class { constructor(t) { this.tracks = t; } },
        AudioContext: class {
            constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
            createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
            createScriptProcessor() {
                capturedProc = { connect() {}, disconnect() {}, onaudioprocess: null };
                return capturedProc;
            }
            createGain() { return { gain: { value: 0 }, connect() {} }; }
        },
        addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { winListeners[ev] = (winListeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) {
            if (ev.type === 'maximus-bridge-stt' && ev.detail?.requestId) {
                sttBridgeReqs.push(ev.detail);
                fakeWin.dispatchEvent(new FakeCustomEvent(`maximus-bridge-stt-res-${ev.detail.requestId}`, {
                    detail: { ok: true, text: 'Oh, that is skinny.' }
                }));
            }
            for (const fn of (winListeners[ev.type] || [])) fn(ev);
        }
    };
    const fakePlayer = {
        id: 'shorts-player',
        clientWidth: 342,
        ...makeAttrs(),
        isSubtitlesOn: () => true,
        toggleSubtitles: () => { toggleCalls++; },
        setOption() {},
        unloadModule: mod => { unloadedModules.push(mod); },
        getPlayerResponse: () => ({
            videoDetails: { videoId: 'KBIKtrmM80Y', defaultAudioLanguage: 'en', title: 'Doctor Who Tenth Meets Eleventh' }
        }),
        getVideoData: () => ({ video_id: 'KBIKtrmM80Y', title: 'Doctor Who Tenth Meets Eleventh' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            return null;
        },
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); return el; }
    };

    const requestFn = async (url, opts) => {
        gtxReqs.push({ url, body: opts?.body || '' });
        return {
            status: 200,
            text: JSON.stringify({ sentences: [{ trans: 'Oh, eso es muy flaco.' }] })
        };
    };

    const started = startManualAiCaptions({
        player: fakePlayer,
        videoId: 'KBIKtrmM80Y',
        userLang: 'es',
        doc: fakeDoc,
        win: fakeWin,
        requestFn
    });
    assert.equal(started, true);
    assert.equal(fakePlayer.getAttribute('data-supratube-ai-subs-active'), '1');
    assert.equal(fakeDoc.documentElement.getAttribute('data-supratube-ai-subs-active'), '1');
    assert.ok(unloadedModules.includes('captions'));
    assert.equal(toggleCalls, 1);
    const iaStyle = elements.get('supratube-ia-cc-style');
    assert.match(iaStyle?.textContent || '', /\[data-supratube-ai-subs-active="1"\] \.ytp-caption-window-container/);

    // Simulate offscreen unavailable -> in-page STT captures PCM16
    fakeWin.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'error', videoId: 'KBIKtrmM80Y', error: 'offscreen unavailable' }
    }));
    const speechBuf = new Float32Array(4096);
    for (let i = 0; i < speechBuf.length; i++) speechBuf[i] = 0.08 * Math.sin(i * 0.1);
    const silenceBuf = new Float32Array(4096);
    for (let i = 0; i < 8; i++) capturedProc.onaudioprocess({ inputBuffer: { getChannelData: () => speechBuf } });
    for (let i = 0; i < 3; i++) capturedProc.onaudioprocess({ inputBuffer: { getChannelData: () => silenceBuf } });

    await new Promise(r => setTimeout(r, 40));
    assert.equal(sttBridgeReqs.length, 1);
    assert.equal(sttBridgeReqs[0].language, 'en');
    assert.equal(sttBridgeReqs[0].modelId, 'onnx-community/whisper-small');
    assert.ok(gtxReqs.some(r => String(r.url).includes('sl=auto') && String(r.url).includes('tl=es')));
    assert.equal(shownHistory.includes('Oh, that is skinny.'), false, 'never flashes untranslated English before Spanish translation');
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'Oh, eso es muy flaco.');

    clearFallbackCaptions(fakeDoc, fakeWin);
    assert.equal(fakePlayer.getAttribute('data-supratube-ai-subs-active'), null);
    assert.equal(fakeDoc.documentElement.getAttribute('data-supratube-ai-subs-active'), null);
});

test('translateCueBatch falls back cleanly through client=it/at/gtx, clients5, and MyMemory when Google rate-limits with 429', async () => {
    const seenUrls = [];
    const out = await translateCueBatch({
        texts: ['As you can see these men are heavily armed.'],
        sourceLang: 'auto',
        targetLang: 'es',
        requestFn: async url => {
            const u = String(url);
            seenUrls.push(u);
            if (u.includes('client=it') || u.includes('client=at') || u.includes('client=gtx') || u.includes('clients5.google.com')) {
                return { status: 429, text: '<html>Too Many Requests</html>' };
            }
            if (u.includes('api.mymemory.translated.net')) {
                return {
                    status: 200,
                    text: JSON.stringify({ responseData: { translatedText: 'Como pueden ver estos hombres están fuertemente armados.' } })
                };
            }
            return { status: 404, text: '' };
        }
    });
    assert.ok(seenUrls.some(u => u.includes('client=it')));
    assert.ok(seenUrls.some(u => u.includes('client=at')));
    assert.ok(seenUrls.some(u => u.includes('client=gtx')));
    assert.ok(seenUrls.some(u => u.includes('clients5.google.com')));
    assert.ok(seenUrls.some(u => u.includes('api.mymemory.translated.net') && u.includes('autodetect%7Ces') && u.includes('de=')));
    assert.deepEqual(out, ['Como pueden ver estos hombres están fuertemente armados.']);
});

test('fallback caption overlay is draggable inside Watch and Shorts players, persists coordinates, and blocks video toggle clicks', () => {
    const store = new Map();
    const createMockEl = tag => {
        const listeners = new Map();
        const attrs = new Map();
        const el = {
            tagName: String(tag || 'div').toUpperCase(),
            id: '',
            className: '',
            textContent: '',
            children: [],
            style: {},
            clientWidth: 800,
            clientHeight: 450,
            offsetWidth: 220,
            offsetHeight: 44,
            appendChild: child => { el.children.push(child); return child; },
            setAttribute: (k, v) => attrs.set(k, String(v)),
            getAttribute: k => (attrs.has(k) ? attrs.get(k) : null),
            removeAttribute: k => attrs.delete(k),
            addEventListener: (ev, fn) => {
                if (!listeners.has(ev)) listeners.set(ev, new Set());
                listeners.get(ev).add(fn);
            },
            removeEventListener: (ev, fn) => {
                listeners.get(ev)?.delete(fn);
            },
            emit: (ev, payload = {}) => {
                for (const fn of [...(listeners.get(ev) || [])]) fn(payload);
            },
            getBoundingClientRect: () => {
                const l = parseFloat(el.style.left);
                const t = parseFloat(el.style.top);
                return {
                    left: Number.isFinite(l) ? l : 290,
                    top: Number.isFinite(t) ? t : 350,
                    width: el.offsetWidth,
                    height: el.offsetHeight
                };
            }
        };
        return el;
    };

    for (const [playerId, pathname, testVid] of [['movie_player', '/watch', 'dQw4w9WgXcQ'], ['shorts-player', '/shorts/abc12345678', 'abc12345678']]) {
        const elements = new Map();
        const winListeners = new Map();
        const videoEl = createMockEl('video');
        let playerClicked = 0;
        const player = createMockEl('div');
        player.id = playerId;
        player.clientWidth = playerId === 'shorts-player' ? 380 : 900;
        player.clientHeight = playerId === 'shorts-player' ? 680 : 500;
        player.offsetWidth = player.clientWidth;
        player.offsetHeight = player.clientHeight;
        player.getBoundingClientRect = () => ({ left: 0, top: 0, width: player.clientWidth, height: player.clientHeight });
        player.appendChild = child => {
            if (child.id) elements.set(child.id, child);
            player.children.push(child);
            return child;
        };
        player.querySelector = sel => (sel === 'video' ? videoEl : (sel === '#supratube-fallback-captions' ? (elements.get('supratube-fallback-captions') || null) : null));
        player.addEventListener('click', () => { playerClicked++; });

        const doc = {
            documentElement: {
                dataset: { supratubeWhisperBridge: '1', supratubeSettings: JSON.stringify({ asrEngine: 'turbo' }) },
                setAttribute() {},
                removeAttribute() {}
            },
            head: createMockEl('head'),
            createElement: tag => createMockEl(tag),
            getElementById: id => elements.get(id) || null,
            querySelector: sel => (sel === 'video' ? videoEl : null),
            querySelectorAll: () => []
        };
        const win = {
            location: { href: pathname === '/watch' ? `https://www.youtube.com/watch?v=${testVid}` : `https://www.youtube.com/shorts/${testVid}`, pathname },
            localStorage: {
                getItem: k => (store.has(k) ? store.get(k) : null),
                setItem: (k, v) => store.set(k, String(v))
            },
            addEventListener: (ev, fn) => {
                if (!winListeners.has(ev)) winListeners.set(ev, new Set());
                winListeners.get(ev).add(fn);
            },
            removeEventListener: (ev, fn) => {
                winListeners.get(ev)?.delete(fn);
            },
            emit: (ev, payload = {}) => {
                for (const fn of [...(winListeners.get(ev) || [])]) fn(payload);
            },
            dispatchEvent: () => {},
            setTimeout,
            clearTimeout
        };

        startManualAiCaptions({
            player,
            videoId: testVid,
            userLang: 'es',
            doc,
            win,
            requestFn: async () => ({ status: 200, text: '' })
        });
        const box = elements.get('supratube-fallback-captions');
        assert.ok(box, `${playerId} created caption overlay`);
        assert.equal(box.style.pointerEvents, 'none');
        assert.equal(box.children[0].style.pointerEvents, 'auto');
        assert.equal(box.children[0].style.cursor, 'grab');

        let stoppedClick = false;
        box.emit('click', { stopPropagation: () => { stoppedClick = true; } });
        assert.equal(stoppedClick, true);
        assert.equal(playerClicked, 0);

        let downStopped = false;
        box.emit('pointerdown', {
            button: 0,
            clientX: 120,
            clientY: 200,
            stopPropagation: () => { downStopped = true; },
            preventDefault: () => {}
        });
        assert.equal(downStopped, true);

        win.emit('pointermove', { clientX: 60, clientY: 80, stopPropagation: () => {} });
        win.emit('pointerup', { stopPropagation: () => {} });
        assert.equal(box.getAttribute('data-supratube-custom-pos'), '1');
        const draggedLeft = parseFloat(box.style.left);
        const draggedTop = parseFloat(box.style.top);
        assert.ok(Number.isFinite(draggedLeft) && draggedLeft >= 4);
        assert.ok(Number.isFinite(draggedTop) && draggedTop >= 4);
        assert.equal(box.style.bottom, 'auto');

        // Next video inherits saved dragged position for this player type, until double-click resets it:
        clearFallbackCaptions(doc, win);
        win.location.href = pathname === '/watch' ? 'https://www.youtube.com/watch?v=xYz98765432' : 'https://www.youtube.com/shorts/xYz98765432';
        startManualAiCaptions({
            player,
            videoId: 'xYz98765432',
            userLang: 'es',
            doc,
            win,
            requestFn: async () => ({ status: 200, text: '' })
        });
        const nextBox = elements.get('supratube-fallback-captions');
        assert.equal(nextBox.getAttribute('data-supratube-custom-pos'), '1');
        assert.equal(parseFloat(nextBox.style.left), draggedLeft);
        assert.equal(parseFloat(nextBox.style.top), draggedTop);

        nextBox.emit('dblclick', { stopPropagation: () => {}, preventDefault: () => {} });
        assert.equal(nextBox.getAttribute('data-supratube-custom-pos'), null);
        assert.equal(nextBox.style.left, pathname === '/watch' ? '8%' : '4%');
        assert.equal(nextBox.style.width, pathname === '/watch' ? '84%' : '92%');

        clearFallbackCaptions(doc, win);
    }
});

test('detectTextLanguageHint identifies Spanish Watch/Shorts metadata without mislabeling neutral gaming/podcast titles as English', () => {
    assert.equal(detectTextLanguageHint('Todo eres tu, Úsalo a tu favor. #jau #rsame #manifestation #fullconcept', ''), 'es');
    assert.equal(detectTextLanguageHint('Resumen del capitulo para todos en español', ''), 'es');
    assert.equal(detectTextLanguageHint('Podcast #42 - GTA VI', ''), '');
    assert.equal(detectTextLanguageHint('How to build an electric motor from scratch', ''), 'en');
});

test('startManualAiCaptions honors aiAudioLang override and renders Spanish AI captions directly without external HTTP translation', () => {
    const cmds = [];
    const reqUrls = [];
    const elements = new Map();
    const listeners = new Map();
    const mk = tag => ({
        tagName: String(tag || 'div').toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild: ch => ch,
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    const videoEl = mk('video');
    const player = {
        id: 'movie_player',
        clientWidth: 900,
        clientHeight: 500,
        children: [],
        style: {},
        getVideoData: () => ({ video_id: 'dQw4w9WgXcQ', title: 'GTA VI Gameplay' }),
        setAttribute() {},
        removeAttribute() {},
        querySelector: sel => (sel === 'video' ? videoEl : (sel === '#supratube-fallback-captions' ? (elements.get('supratube-fallback-captions') || null) : null)),
        querySelectorAll: () => [],
        appendChild: ch => { if (ch.id) elements.set(ch.id, ch); return ch; }
    };
    const doc = {
        documentElement: {
            dataset: {
                supratubeWhisperBridge: '1',
                supratubeSettings: JSON.stringify({ asrEngine: 'turbo', aiAudioLang: 'es' })
            },
            setAttribute() {},
            removeAttribute() {}
        },
        head: mk('head'),
        createElement: tag => {
            const el = mk(tag);
            el.appendChild = c => { el.children.push(c); return c; };
            return el;
        },
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === 'video' ? videoEl : null),
        querySelectorAll: () => []
    };
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', pathname: '/watch' },
        CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i?.detail; } },
        addEventListener: (ev, fn) => {
            if (!listeners.has(ev)) listeners.set(ev, new Set());
            listeners.get(ev).add(fn);
        },
        removeEventListener: (ev, fn) => listeners.get(ev)?.delete(fn),
        dispatchEvent: ev => {
            if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev);
        },
        setTimeout,
        clearTimeout
    };

    const ok = startManualAiCaptions({
        player,
        videoId: 'dQw4w9WgXcQ',
        userLang: 'es',
        doc,
        win,
        requestFn: async url => { reqUrls.push(String(url)); return { status: 200, text: '' }; }
    });
    assert.equal(ok, true);
    assert.equal(cmds[0].spokenLang, 'es');
    assert.equal(cmds[0].aiAudioLang, 'es');

    // Short Spanish phrase from Sherpa ES renders IMMEDIATELY without hitting translate.googleapis.com:
    win.dispatchEvent(new win.CustomEvent('supratube-whisper-evt', {
        detail: {
            kind: 'caption',
            videoId: 'dQw4w9WgXcQ',
            engine: 'whisper',
            lang: 'es',
            raw: 'No preguntes si',
            translated: 'No preguntes si'
        }
    }));
    assert.equal(reqUrls.length, 0);
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'No preguntes si');
    clearFallbackCaptions(doc, win);
});

test('startWhisperLiveFallback stops concurrent in-page thread on offscreen reply and ignores post-caption loading banners', async () => {
    const elements = new Map();
    let capturedProc = null;
    const videoEl = {
        currentTime: 2,
        paused: false,
        ended: false,
        muted: false,
        volume: 1,
        setAttribute() {},
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {},
        captureStream: () => ({ getAudioTracks: () => [{ kind: 'audio', readyState: 'live' }] })
    };
    const makeAttrs = (init = {}) => {
        const map = { ...init };
        return {
            setAttribute(k, v) { map[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(map, k); },
            removeAttribute(k) { delete map[k]; }
        };
    };
    const createNode = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        style: {},
        children: [],
        parentElement: null,
        ...makeAttrs(),
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        insertBefore(c) { return this.appendChild(c); },
        replaceChildren() { this.children = []; },
        remove() { if (this.id) elements.delete(this.id); },
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener() {},
        removeEventListener() {}
    });

    const doc = {
        head: createNode('head'),
        documentElement: { ...makeAttrs(), dataset: { supratubeWhisperBridge: '1', maximusBridge: '1' } },
        createElement: tag => createNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const winListeners = {};
    const sttBridgeReqs = [];
    class FakeCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
    const win = {
        location: { href: 'https://www.youtube.com/shorts/noOverlap99', pathname: '/shorts/noOverlap99' },
        CustomEvent: FakeCustomEvent,
        MediaStream: class { constructor(t) { this.tracks = t; } },
        AudioContext: class {
            constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
            createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
            createScriptProcessor() {
                capturedProc = { connect() {}, disconnect() {}, onaudioprocess: null };
                return capturedProc;
            }
            createGain() { return { gain: { value: 0 }, connect() {} }; }
        },
        addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { winListeners[ev] = (winListeners[ev] || []).filter(f => f !== fn); },
        dispatchEvent(ev) {
            if (ev.type === 'maximus-bridge-stt' && ev.detail?.requestId) {
                sttBridgeReqs.push(ev.detail);
                win.dispatchEvent(new FakeCustomEvent(`maximus-bridge-stt-res-${ev.detail.requestId}`, {
                    detail: { ok: true, text: 'Fallback one' }
                }));
            }
            for (const fn of [...(winListeners[ev.type] || [])]) fn(ev);
        }
    };
    const player = {
        id: 'shorts-player',
        clientWidth: 380,
        ...makeAttrs(),
        getVideoData: () => ({ video_id: 'noOverlap99' }),
        querySelector: sel => (sel === 'video' ? videoEl : (sel === '#supratube-fallback-captions' ? (elements.get('supratube-fallback-captions') || null) : null)),
        querySelectorAll: () => [],
        appendChild: el => { if (el.id) elements.set(el.id, el); return el; }
    };

    const ok = startManualAiCaptions({
        player,
        videoId: 'noOverlap99',
        userLang: 'es',
        doc,
        win,
        requestFn: async () => ({ status: 200, text: JSON.stringify({ sentences: [{ trans: 'Respaldo uno' }] }) })
    });
    assert.equal(ok, true);

    // 1. Transient error starts in-page STT thread.
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'error', videoId: 'noOverlap99', error: 'offscreen warm-up' }
    }));
    assert.ok(capturedProc && typeof capturedProc.onaudioprocess === 'function');

    // 2. When offscreen worker starts replying, in-page STT thread is terminated immediately so both never coexist.
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'caption', videoId: 'noOverlap99', mode: 'final', engine: 'turbo', lang: 'es', raw: 'Dijo pepito.', translated: 'Dijo pepito.' }
    }));
    assert.equal(capturedProc.onaudioprocess, null);
    assert.equal(sttBridgeReqs.length, 0);
    const box = elements.get('supratube-fallback-captions');
    assert.equal(box?.children[0]?.textContent, 'Dijo pepito.');

    // 3. Stale/duplicate loading progress, lang_detected, ready, or waiting_play events NEVER overwrite active captions.
    for (const evt of [
        { kind: 'progress', videoId: 'noOverlap99', pct: 35 },
        { kind: 'lang_detected', videoId: 'noOverlap99', lang: 'en' },
        { kind: 'waiting_play', videoId: 'noOverlap99' },
        { kind: 'ready', videoId: 'noOverlap99' }
    ]) {
        win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: evt }));
        assert.equal(box?.children[0]?.textContent, 'Dijo pepito.', `must ignore ${evt.kind} after caption received`);
    }

    clearFallbackCaptions(doc, win);
});

test('AI mode purges stale v1 corner drag position, places corner notice top-left, bottom-center 2-line captions, and stitches leading dots live', () => {
    const store = new Map([
        ['supratube_caption_pos_v1', JSON.stringify({ watch: { leftPct: 0.05, topPct: 0.65 } })]
    ]);
    const elements = new Map();
    const listeners = new Map();
    const mk = tag => ({
        tagName: String(tag || 'div').toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild: ch => { elAdd(ch); return ch; },
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    const elAdd = () => {};
    const createNode = tag => {
        const node = {
            tagName: String(tag || 'div').toUpperCase(),
            id: '',
            className: '',
            textContent: '',
            children: [],
            style: {},
            appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
            remove() { if (this.id) elements.delete(this.id); },
            setAttribute() {},
            getAttribute: () => null,
            removeAttribute() {},
            addEventListener() {},
            removeEventListener() {}
        };
        return node;
    };
    const videoEl = createNode('video');
    videoEl.paused = false;
    const player = createNode('div');
    player.id = 'movie_player';
    player.clientWidth = 960;
    player.clientHeight = 540;
    player.getVideoData = () => ({ video_id: 'tradUiVid01' });
    player.querySelector = sel => {
        if (sel === 'video') return videoEl;
        if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
        if (sel === '#supratube-ai-corner-box') return elements.get('supratube-ai-corner-box') || null;
        return null;
    };
    player.querySelectorAll = () => [];
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1' }, setAttribute() {}, removeAttribute() {} },
        head: createNode('head'),
        createElement: tag => createNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === 'video' ? videoEl : null),
        querySelectorAll: () => []
    };
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=tradUiVid01', pathname: '/watch' },
        localStorage: {
            getItem: k => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: k => store.delete(k)
        },
        CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i?.detail; } },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) { for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev); },
        setTimeout,
        clearTimeout
    };

    const ok = startManualAiCaptions({
        player,
        videoId: 'tradUiVid01',
        userLang: 'es',
        doc,
        win,
        requestFn: async () => ({ status: 200, text: '' })
    });
    assert.equal(ok, true);
    // Stale v1 bottom-left position purged -> box centered at bottom-center, corner notice top-left:
    assert.equal(store.has('supratube_caption_pos_v1'), false);
    const box = elements.get('supratube-fallback-captions');
    const cornerBox = elements.get('supratube-ai-corner-box');
    assert.equal(cornerBox?.style.left, '5.5%');
    assert.equal(cornerBox?.style.top, '7.5%');
    assert.equal(cornerBox?.children[0]?.textContent, 'Español (generado automáticamente)\nHaz clic en ⚙ para acceder a la configuración.');
    assert.equal(box?.style.left, '8%');
    assert.equal(box?.style.width, '84%');
    assert.equal(box?.style.bottom, '9.5%');
    assert.equal(box?.style.transform, 'none');
    assert.equal(box?.style.textAlign, 'center');
    assert.equal(box?.children[0]?.style.display, 'inline-block');

    const long132 = 'Sale de tu móvil junto a un identificador y el de la persona a la que estás escribiendo hacia los servidores. Entonces, saben incluso';
    const longFormattedLines = formatTraditionalTwoLines(long132, 42).split('\n');
    assert.ok(longFormattedLines.length <= 2 && longFormattedLines.every(l => l.length <= 42));
    const liveSeg = createLiveTraditionalSegmenter({ maxCueChars: 76, maxLineChars: 42 });
    for (const mode of ['interim', 'final']) {
        const outLines = liveSeg.push(long132, { mode, nowMs: 5000 }).split('\n');
        assert.ok(outLines.length <= 2 && outLines.every(l => l.length <= 42));
    }

    // Live caption stream stitches deferred leading punctuation and keeps 2 traditional lines:
    const emitCap = (raw, translated) => win.dispatchEvent(new win.CustomEvent('supratube-whisper-evt', {
        detail: { kind: 'caption', videoId: 'tradUiVid01', mode: 'final', engine: 'turbo', lang: 'es', raw, translated }
    }));
    emitCap('pepito dijo', 'pepito dijo');
    assert.equal(box?.children[0]?.textContent, 'Pepito dijo');
    assert.equal(box?.children[0]?.children?.[0]?.style.display, 'block');
    assert.equal(box?.children[0]?.children?.[0]?.style.background, 'transparent');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.display, 'inline');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.boxDecorationBreak, 'clone');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.WebkitBoxDecorationBreak, 'clone');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.lineHeight, '1.32');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.padding, '0.06em 0.32em');
    assert.equal(box?.children[0]?.children?.[0]?.children?.[0]?.style.borderRadius, '0px');
    emitCap('. Lo mas importante', '. Lo mas importante');
    assert.equal(box?.children[0]?.textContent, 'Pepito dijo. Lo mas importante');
    emitCap('que piñas del monje', 'que piñas del monje');
    assert.equal(box?.children[0]?.textContent, 'Pepito dijo. Lo mas importante\nque piñas del monje');
    emitCap('. entonces pepito dijo', '. entonces pepito dijo');
    assert.equal(box?.children[0]?.textContent, 'que piñas del monje. Entonces pepito dijo');
    assert.equal(formatTraditionalTwoLines('la pueden utilizar. No se sabe para qué. Otro caso de no se sabe', 38).includes('\n'), true);
    assert.equal(typeof createLiveTraditionalSegmenter, 'function');

    clearFallbackCaptions(doc, win);
    assert.equal(elements.get('supratube-ai-corner-box'), undefined);
});

test('renderOverlayCaptionLines creates stacked non-overlapping square-cornered caption lines and scrapes YouTube gear SVG', () => {
    const createNode = tag => ({
        nodeType: 1,
        tagName: String(tag).toUpperCase(),
        className: '',
        textContent: '',
        attrs: {},
        style: {},
        children: [],
        setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); },
        getAttribute(k) { return this.attrs[k] ?? null; },
        removeAttribute(k) { delete this.attrs[k]; },
        querySelector(sel) {
            if (sel === '.supratube-yt-gear-icon') {
                for (const c of this.children) {
                    if (c?.className === 'supratube-yt-gear-icon') return c;
                    const nested = c?.querySelector?.(sel);
                    if (nested) return nested;
                }
            }
            return null;
        },
        querySelectorAll() { return []; },
        appendChild(c) { if (c && typeof c === 'object' && !c.isText) this.children.push(c); return c; }
    });
    const scrapedSvg = createNode('svg');
    scrapedSvg.cloneNode = () => {
        const copy = createNode('svg');
        copy.attrs.clonedFromYt = '1';
        return copy;
    };
    const fakePlayer = {
        querySelector: sel => (sel === '.ytp-settings-button svg' ? scrapedSvg : null)
    };
    const fakeDoc = {
        createElement: tag => createNode(tag),
        createElementNS: (_ns, tag) => createNode(tag),
        createTextNode: txt => ({ isText: true, textContent: txt }),
        querySelector: () => null
    };

    const seg1 = createNode('span');
    renderOverlayCaptionLines(seg1, 'Una línea corta', fakeDoc, { isShorts: false, fontPx: 22, align: 'center' });
    assert.equal(seg1.style.display, 'inline-block');
    assert.equal(seg1.children.length, 1);
    assert.equal(seg1.children[0].className, 'supratube-caption-row');
    assert.equal(seg1.children[0].style.display, 'block');
    assert.equal(seg1.children[0].style.background, 'transparent');
    assert.equal(seg1.children[0].children[0].className, 'supratube-caption-line');
    assert.equal(seg1.children[0].children[0].style.display, 'inline');
    assert.equal(seg1.children[0].children[0].style.boxDecorationBreak, 'clone');
    assert.equal(seg1.children[0].children[0].style.WebkitBoxDecorationBreak, 'clone');
    assert.equal(seg1.children[0].children[0].style.borderRadius, '0px');
    assert.equal(seg1.children[0].children[0].style.lineHeight, '1.32');
    assert.equal(seg1.children[0].children[0].style.padding, '0.06em 0.32em');

    const seg2 = createNode('span');
    renderOverlayCaptionLines(seg2, 'En cuanto te encuentres mejor, les llamaré\nteléfono. Mejor', fakeDoc, { isShorts: false, fontPx: 22, align: 'center' });
    assert.equal(seg2.children.length, 2);
    assert.equal(seg2.children[0].children[0].style.borderRadius, '0px');
    assert.equal(seg2.children[1].children[0].style.borderRadius, '0px');

    const segShorts = createNode('span');
    renderOverlayCaptionLines(segShorts, 'Línea corta\nSegunda línea mucho más larga', fakeDoc, { isShorts: true, fontPx: 18, align: 'center' });
    assert.equal(segShorts.children[0].style.textAlign, 'center');
    assert.equal(segShorts.children[0].children[0].style.borderRadius, '0px');
    assert.equal(segShorts.children[1].children[0].style.borderRadius, '0px');

    const gearBanner = createNode('span');
    renderOverlayCaptionLines(
        gearBanner,
        'Español (generado automáticamente)\nHaz clic en ⚙ para acceder a la configuración.',
        fakeDoc,
        { isShorts: false, fontPx: 18, align: 'left', player: fakePlayer }
    );
    const gearIcon = gearBanner.children[1].querySelector('.supratube-yt-gear-icon');
    assert.ok(gearIcon, 'corner line must embed cloned YouTube settings gear SVG');
    assert.equal(gearIcon.attrs.clonedFromYt, '1');
    const fallbackGear = cloneYouTubeSettingsGearSvg(fakeDoc, null);
    assert.ok(fallbackGear && fallbackGear.className === 'supratube-yt-gear-icon');
});

test('MP4/WebM container timestamp parsers, SRT cue merger, and priority segment selector work cleanly', () => {
    const mkMp4Box = (tag, payload) => {
        const out = new Uint8Array(8 + payload.length);
        const dv = new DataView(out.buffer);
        dv.setUint32(0, out.length, false);
        for (let i = 0; i < 4; i++) out[4 + i] = tag.charCodeAt(i);
        out.set(payload, 8);
        return out;
    };
    const mdhdPayload = new Uint8Array(24);
    new DataView(mdhdPayload.buffer).setUint32(12, 48000, false);
    const moov = mkMp4Box('moov', mkMp4Box('trak', mkMp4Box('mdia', mkMp4Box('mdhd', mdhdPayload))));
    assert.equal(parseMp4Timescale(moov), 48000);

    const tfdtPayload = new Uint8Array(8);
    new DataView(tfdtPayload.buffer).setUint32(4, 240000, false);
    const moof = mkMp4Box('moof', mkMp4Box('traf', mkMp4Box('tfdt', tfdtPayload)));
    assert.equal(parseMp4TfdtSec(moof, 48000), 5);

    const webmInit = new Uint8Array([
        0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01,
        0x18, 0x53, 0x80, 0x67, 0x88, // Segment VINT size = 8 bytes (finite, too small!)
        0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40, 0x00 // TimecodeScale = 1,000,000
    ]);
    assert.equal(parseWebmTimecodeScale(webmInit), 1000000);
    const patchedWebm = normalizeWebmSegmentSize(new Uint8Array([...webmInit, 0x1f, 0x43, 0xb6, 0x75, 0x86, 0xe7, 0x82, 0x0f, 0xa0, 0xaa, 0xbb]));
    assert.equal(patchedWebm[13], 0xff); // patched to EBML unknown size

    const webmCluster = new Uint8Array([0x1f, 0x43, 0xb6, 0x75, 0x84, 0xe7, 0x82, 0x13, 0x88]); // Timecode = 5000 ticks -> 5s
    assert.equal(parseWebmClusterStartSec(webmCluster, 1000000), 5);

    const merged = mergeSrtSegmentCues(
        [{ start: 0, end: 5, text: 'Primera vieja' }, { start: 10, end: 15, text: 'Tercera' }],
        5,
        10,
        [{ start: 4.8, end: 9.8, text: 'Segunda nueva' }]
    );
    assert.equal(merged.length, 3);
    assert.equal(merged[0].end, 4.8);
    assert.equal(merged[1].text, 'Segunda nueva');
    assert.match(buildSrtTextFromCues(merged), /1\n00:00:00,000 --> 00:00:04,800\nPrimera vieja/);
    assert.equal(formatSrtTimestamp(65.125), '00:01:05,125');

    // Seam overlap deduplication keeps trailing new words without duplicating shared boundary words:
    const seamMerged = mergeSrtSegmentCues(
        [{ start: 6.0, end: 10.1, text: 'Todo lo que necesitamos' }],
        10.0,
        20.0,
        [{ start: 9.2, end: 13.0, text: 'necesitamos para sobrevivir está aquí' }]
    );
    assert.equal(seamMerged.length, 2);
    assert.equal(seamMerged[1].text, 'para sobrevivir está aquí');
    assert.equal(seamMerged[1].start, 10.1);

    const segs = [
        { seq: 1, startSec: 0, endSec: 10 },
        { seq: 2, startSec: 10, endSec: 20 },
        { seq: 3, startSec: 20, endSec: 30 }
    ];
    const pickedNow = selectNextPretranscribeSegment(segs, [{ start: 0, end: 10 }], 22);
    assert.equal(pickedNow?.seq, 3); // currentTime 22s takes priority over seq 2 ahead of 0
    const pickedAhead = selectNextPretranscribeSegment(segs, [{ start: 0, end: 10 }, { start: 20, end: 30 }], 8);
    assert.equal(pickedAhead?.seq, 2);
});

test('startManualAiCaptions pre-transcribes buffered MSE segments into timed SRT cues and supports seek backward/forward', async () => {
    const store = new Map();
    const elements = new Map();
    const cmds = [];
    const listeners = new Map();
    const createNode = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        remove() { if (this.id) elements.delete(this.id); },
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    const vidListeners = new Map();
    const videoEl = {
        ...createNode('video'),
        currentTime: 2,
        paused: false,
        ended: false,
        addEventListener(ev, fn) { if (!vidListeners.has(ev)) vidListeners.set(ev, new Set()); vidListeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { vidListeners.get(ev)?.delete(fn); },
        emit(ev) { for (const fn of [...(vidListeners.get(ev) || [])]) fn(); }
    };
    const player = {
        ...createNode('div'),
        id: 'movie_player',
        clientWidth: 960,
        clientHeight: 540,
        getVideoData: () => ({ video_id: 'srtPreVid01' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            if (sel === '#supratube-ai-corner-box') return elements.get('supratube-ai-corner-box') || null;
            return null;
        },
        querySelectorAll: () => []
    };
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1' }, setAttribute() {}, removeAttribute() {} },
        head: createNode('head'),
        createElement: tag => createNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const segments = [
        { seq: 1, videoId: 'srtPreVid01', startSec: 0, endSec: 5, mimeType: 'audio/mp4', initSeg: new Uint8Array([1, 2]), bytes: new Uint8Array([3, 4]) },
        { seq: 2, videoId: 'srtPreVid01', startSec: 5, endSec: 10, mimeType: 'audio/mp4', initSeg: new Uint8Array([1, 2]), bytes: new Uint8Array([5, 6]) }
    ];
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=srtPreVid01', pathname: '/watch' },
        localStorage: { getItem: k => store.get(k) || null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
        CustomEvent: FakeCustomEvent,
        __supratubeAudioTap: {
            installed: true,
            getSegments: vid => (vid === 'srtPreVid01' ? segments : [])
        },
        AudioContext: class {
            async decodeAudioData() {
                return {
                    numberOfChannels: 1,
                    sampleRate: 16000,
                    length: 16000 * 5,
                    getChannelData: () => new Float32Array(16000 * 5)
                };
            }
            close() {}
        },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) {
            if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev);
        },
        setTimeout,
        clearTimeout
    };

    const ok = startManualAiCaptions({ player, videoId: 'srtPreVid01', userLang: 'es', doc, win });
    assert.equal(ok, true);
    assert.equal(cmds[0]?.pretranscribeOnly, true);

    // Ack triggers segment 1 (covering currentTime=2) decoding and dispatch
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'ack', videoId: 'srtPreVid01' } }));
    await new Promise(r => setTimeout(r, 25));
    const segCmd1 = cmds.find(c => c.action === 'transcribe_segment');
    assert.ok(segCmd1 && segCmd1.validStartSec === 0 && segCmd1.validEndSec === 5);

    // Deliver SRT cues for segment 1 -> renders synchronously at currentTime=2
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: {
            kind: 'srt_segment',
            videoId: 'srtPreVid01',
            segId: segCmd1.segId,
            startSec: 0,
            endSec: 5,
            validStartSec: 0,
            validEndSec: 5,
            cues: [{ start: 1, end: 4, text: 'Primera frase tradicional' }]
        }
    }));
    await new Promise(r => setTimeout(r, 25));
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'Primera frase tradicional');

    // Worker automatically pumped segment 2 [5..10s] ahead in background!
    const segCmd2 = cmds.filter(c => c.action === 'transcribe_segment')[1];
    assert.ok(segCmd2 && segCmd2.validStartSec === 5);
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: {
            kind: 'srt_segment',
            videoId: 'srtPreVid01',
            segId: segCmd2.segId,
            startSec: 4.2,
            endSec: 10,
            validStartSec: 5,
            validEndSec: 10,
            cues: [{ start: 6, end: 9, text: 'Segunda frase futura' }]
        }
    }));

    // Seeking forward renders cue 2; seeking backward replays cue 1 instantly without re-transcribing
    videoEl.currentTime = 7;
    videoEl.emit('timeupdate');
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'Segunda frase futura');

    videoEl.currentTime = 2;
    videoEl.emit('seeked');
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'Primera frase tradicional');

    clearFallbackCaptions(doc, win);
});

test('applyPreferredAudioTrack switches multi-audio videos (MrBeast) to userLang by default and respects manual English selection', async () => {
    const enTrack = { id: 'en.4', isDefault: true, getLanguageInfo: () => ({ id: 'en.4', isAutoDubbed: false }) };
    const esAutoTrack = { id: 'es-US.10', isAutoDubbed: true, getLanguageInfo: () => ({ id: 'es-US.10', isAutoDubbed: true }) };
    const esNativeTrack = { id: 'es-419.3', isAutoDubbed: false, getLanguageInfo: () => ({ id: 'es-419.3', isAutoDubbed: false }) };

    assert.equal(findBestUserAudioTrack([enTrack, esAutoTrack, esNativeTrack], 'es'), esNativeTrack);

    let activeTrack = enTrack;
    let subsOn = false;
    let activeCap = null;
    const setOptionCalls = [];
    const win = { location: { href: 'https://www.youtube.com/watch?v=q6fgVVmdpgY', pathname: '/watch' } };
    const player = {
        getVideoData: () => ({ video_id: 'q6fgVVmdpgY' }),
        loadModule() {},
        isSubtitlesOn: () => subsOn,
        toggleSubtitles: () => { subsOn = !subsOn; },
        getAudioTrack: () => activeTrack,
        setAudioTrack: tr => { activeTrack = tr; },
        getAvailableAudioTracks: () => [enTrack, esAutoTrack, esNativeTrack],
        getOption: (_m, k) => {
            if (k === 'tracklist') return [{ languageCode: 'en', vss_id: '.en', is_translateable: true }];
            if (k === 'track') return activeCap;
            return null;
        },
        setOption: (_m, k, v) => {
            setOptionCalls.push([k, v]);
            if (k === 'track') {
                activeCap = v;
                subsOn = Boolean(v?.languageCode);
            }
        },
        getPlayerResponse: () => ({
            videoDetails: { videoId: 'q6fgVVmdpgY' },
            captions: { playerCaptionsTracklistRenderer: { translationLanguages: [{ languageCode: 'es', languageName: { simpleText: 'Español' } }] } }
        })
    };

    // 1. Default behavior: user hasn't touched audio track -> switches automatically to Spanish audio & disables redundant subs
    const autoApplied = await applySmartSubtitles(player, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'q6fgVVmdpgY',
        win,
        skipFallbackCheck: true
    });
    assert.equal(activeTrack, esNativeTrack);
    assert.equal(autoApplied, false);

    // 2. Manual user override: user manually picks English -> SupraTube leaves English active & turns on Spanish captions!
    markManualAudioTrackSelection(win, 'q6fgVVmdpgY');
    activeTrack = enTrack;
    const manualSubRes = await applySmartSubtitles(player, {
        enabled: true,
        userLang: 'es',
        expectedVideoId: 'q6fgVVmdpgY',
        win,
        skipFallbackCheck: true
    });
    assert.equal(activeTrack, enTrack);
    assert.equal(manualSubRes, true);
    assert.equal(activeCap?.translationLanguage?.languageCode, 'es');

    // 3. Drift detection even without UI click listener on a new auto-confirmed video:
    const win2 = { location: { href: 'https://www.youtube.com/watch?v=driftVid02', pathname: '/watch' } };
    let track2 = esNativeTrack;
    const player2 = {
        getAudioTrack: () => track2,
        setAudioTrack: tr => { track2 = tr; },
        getAvailableAudioTracks: () => [enTrack, esNativeTrack]
    };
    applyPreferredAudioTrack(player2, { userLang: 'es', videoId: 'driftVid02', win: win2 });
    track2 = enTrack; // user switched track via external player API
    const driftRes = applyPreferredAudioTrack(player2, { userLang: 'es', videoId: 'driftVid02', win: win2 });
    assert.equal(driftRes.switched, false);
    assert.equal(driftRes.manualDetected, true);
    assert.equal(track2, enTrack);
});

test('partitionSegmentsForParallelWorkers splits long buffered videos into 2 concurrent workers in startManualAiCaptions', async () => {
    const fourSegs = [
        { seq: 1, videoId: 'parVid01', startSec: 0, endSec: 5, mimeType: 'audio/mp4', initSeg: new Uint8Array([1]), bytes: new Uint8Array([2]) },
        { seq: 2, videoId: 'parVid01', startSec: 5, endSec: 10, mimeType: 'audio/mp4', initSeg: new Uint8Array([1]), bytes: new Uint8Array([3]) },
        { seq: 3, videoId: 'parVid01', startSec: 10, endSec: 15, mimeType: 'audio/mp4', initSeg: new Uint8Array([1]), bytes: new Uint8Array([4]) },
        { seq: 4, videoId: 'parVid01', startSec: 15, endSec: 20, mimeType: 'audio/mp4', initSeg: new Uint8Array([1]), bytes: new Uint8Array([5]) }
    ];
    const part = partitionSegmentsForParallelWorkers(fourSegs, [], 1, new Set());
    assert.equal(part.worker0Next?.seq, 1);
    assert.equal(part.worker1Next?.seq, 3);

    const elements = new Map();
    const cmds = [];
    const listeners = new Map();
    const mk = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        remove() { if (this.id) elements.delete(this.id); },
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    const videoEl = { ...mk('video'), currentTime: 1, paused: false, ended: false };
    const player = {
        ...mk('div'),
        id: 'movie_player',
        clientWidth: 960,
        clientHeight: 540,
        getVideoData: () => ({ video_id: 'parVid01' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            if (sel === '#supratube-ai-corner-box') return elements.get('supratube-ai-corner-box') || null;
            return null;
        },
        querySelectorAll: () => []
    };
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1' }, setAttribute() {}, removeAttribute() {} },
        head: mk('head'),
        createElement: tag => mk(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=parVid01', pathname: '/watch' },
        CustomEvent: FakeCustomEvent,
        __supratubeAudioTap: { installed: true, getSegments: vid => (vid === 'parVid01' ? fourSegs : []) },
        AudioContext: class {
            async decodeAudioData() {
                return { numberOfChannels: 1, sampleRate: 16000, length: 16000 * 5, getChannelData: () => new Float32Array(16000 * 5) };
            }
            close() {}
        },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) {
            if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev);
        },
        setTimeout,
        clearTimeout
    };

    startManualAiCaptions({ player, videoId: 'parVid01', userLang: 'es', doc, win });
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'ack', videoId: 'parVid01' } }));
    await new Promise(r => setTimeout(r, 35));

    const segCmds = cmds.filter(c => c.action === 'transcribe_segment');
    assert.equal(segCmds.length, 2);
    assert.deepEqual(segCmds.map(c => c.workerIndex).sort(), [0, 1]);
    assert.deepEqual(segCmds.map(c => c.validStartSec).sort((a, b) => a - b), [0, 10]);

    clearFallbackCaptions(doc, win);
});

test('BitTorrent sidx fragment streaming via VISIONOS Innertube pre-transcribes unplayed paused video with 2 workers and zero 5-minute chunks', async () => {
    // 1. Build a valid 32-byte ftyp init (end=31 >= 24) + 56-byte sidx box (2 x 5s fragments: bytes 88..187 and 188..307)
    const hdr = new Uint8Array(88);
    const dv = new DataView(hdr.buffer);
    dv.setUint32(0, 32);
    hdr.set([0x66, 0x74, 0x79, 0x70], 4); // 'ftyp'
    dv.setUint32(32, 56);
    hdr.set([0x73, 0x69, 0x64, 0x78], 36); // 'sidx'
    dv.setUint32(44, 1); // reference_ID
    dv.setUint32(48, 48000); // timescale
    dv.setUint16(62, 2); // reference_count
    dv.setUint32(64, 100); // ref 0 size
    dv.setUint32(68, 240000); // 5.0s
    dv.setUint32(76, 120); // ref 1 size
    dv.setUint32(80, 240000); // 5.0s

    const sidxParsed = parseMp4SidxFragments(hdr.subarray(32), 32);
    assert.equal(sidxParsed?.timescale, 48000);
    assert.equal(sidxParsed?.fragments?.length, 2);
    assert.deepEqual(
        sidxParsed.fragments.map(f => [f.startSec, f.endSec, f.byteStart, f.byteEnd]),
        [[0, 5, 88, 187], [5, 10, 188, 307]]
    );

    // 2. Direct audio selector skips sabr=1 and prefers matching audioTrack + compact bitrate
    const bestFmt = selectBestDirectAudioFormat([
        { mimeType: 'audio/mp4', bitrate: 128000, url: 'https://rr.googlevideo.com/videoplayback?sabr=1&mime=audio/mp4', audioTrack: { id: 'es.10' } },
        { mimeType: 'audio/mp4', bitrate: 128000, url: 'https://rr.googlevideo.com/videoplayback?mime=audio/mp4', audioTrack: { id: 'en.4', audioIsDefault: true } },
        { mimeType: 'audio/webm', bitrate: 96000, url: 'https://rr.googlevideo.com/videoplayback?mime=audio/webm', audioTrack: { id: 'es-419.10' } }
    ], 'es');
    assert.match(bestFmt?.url || '', /mime=audio\/webm/);

    // 3. buildChunkedWindowsFromPcm16 keeps sequential overlapping windows without 5-minute splitting
    const pcm30s = new Int16Array(16000 * 30);
    const wins30s = buildChunkedWindowsFromPcm16(pcm30s, 30);
    assert.equal(wins30s.length, 3);
    assert.equal(wins30s[1].wStartSec, 9.2);

    // 4. 2-worker sequential torrent queue distributes playhead fragments cleanly (capped at 2)
    const segs = [
        { seq: 1, videoId: 'pausedTor1', startSec: 0, endSec: 5, isTorrentFragment: true, url: 'https://rr.googlevideo.com/videoplayback?id=pausedTor1', initSeg: hdr.slice(0, 32), byteStart: 88, byteEnd: 187, mimeType: 'audio/mp4' },
        { seq: 2, videoId: 'pausedTor1', startSec: 5, endSec: 10, isTorrentFragment: true, url: 'https://rr.googlevideo.com/videoplayback?id=pausedTor1', initSeg: hdr.slice(0, 32), byteStart: 188, byteEnd: 307, mimeType: 'audio/mp4' }
    ];
    const part2 = partitionSegmentsForParallelWorkers(segs, [], 0, new Set(), { workerCount: 2 });
    assert.deepEqual(part2.workerNexts.map(s => s?.startSec), [0, 5]);

    // 5. resolveTorrentAudioManifest queries VISIONOS (client 101) when playerResponse lacks adaptiveFormats
    const playerCalls = [];
    const rangeRequests = [];
    const elements = new Map();
    const cmds = [];
    const listeners = new Map();
    const mk = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        remove() { if (this.id) elements.delete(this.id); },
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    // Video is PAUSED at t=0 and __supratubeAudioTap has 0 MSE segments (never pressed Play):
    const videoEl = { ...mk('video'), currentTime: 0, duration: 900, paused: true, ended: false };
    const player = {
        ...mk('div'),
        id: 'movie_player',
        clientWidth: 960,
        clientHeight: 540,
        getDuration: () => 900,
        getVideoData: () => ({ video_id: 'pausedTor1' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            if (sel === '#supratube-ai-corner-box') return elements.get('supratube-ai-corner-box') || null;
            return null;
        },
        querySelectorAll: () => []
    };
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1', supratubeSettings: JSON.stringify({ asrEngine: 'turbo' }) }, setAttribute() {}, removeAttribute() {} },
        head: mk('head'),
        createElement: tag => mk(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=pausedTor1', pathname: '/watch', origin: 'https://www.youtube.com' },
        ytcfg: { get: k => (k === 'INNERTUBE_API_KEY' ? 'test_key' : (k === 'VISITOR_DATA' ? 'CgtTestVisitor' : '')) },
        CustomEvent: FakeCustomEvent,
        __supratubeAudioTap: { installed: true, getSegments: () => [] },
        fetch: async (url, init = {}) => {
            const u = String(url);
            if (u.includes('/youtubei/v1/player')) {
                playerCalls.push({ clientName: init.headers?.['X-YouTube-Client-Name'], visitor: init.headers?.['X-Goog-Visitor-Id'], body: JSON.parse(init.body || '{}') });
                return {
                    ok: true,
                    text: async () => JSON.stringify({
                        videoDetails: { videoId: 'pausedTor1', lengthSeconds: '900' },
                        streamingData: {
                            adaptiveFormats: [{
                                itag: 140,
                                mimeType: 'audio/mp4; codecs="mp4a.40.2"',
                                bitrate: 128000,
                                approxDurationMs: '10000',
                                initRange: { start: '0', end: '31' },
                                indexRange: { start: '32', end: '87' },
                                url: 'https://rr1---sn.googlevideo.com/videoplayback?mime=audio%2Fmp4&id=pausedTor1'
                            }]
                        }
                    })
                };
            }
            if (u.includes('range=0-87')) {
                rangeRequests.push(u);
                return { ok: true, arrayBuffer: async () => hdr.buffer.slice(0) };
            }
            const mRange = u.match(/range=(\d+)-(\d+)/);
            if (mRange) {
                rangeRequests.push(u);
                const len = Number(mRange[2]) - Number(mRange[1]) + 1;
                return { ok: true, arrayBuffer: async () => new Uint8Array(len).fill(7).buffer };
            }
            return { ok: false, status: 404 };
        },
        AudioContext: class {
            async decodeAudioData() {
                return { numberOfChannels: 1, sampleRate: 16000, length: 16000 * 5, getChannelData: () => new Float32Array(16000 * 5) };
            }
            close() {}
        },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) {
            if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev);
        },
        setTimeout,
        clearTimeout
    };

    const manifest = await resolveTorrentAudioManifest({ videoId: 'pausedTor1', player, doc, win });
    assert.equal(manifest?.mode, 'sidx');
    assert.equal(manifest?.client, 'VISIONOS');
    assert.equal(manifest?.fragments?.length, 2);
    assert.equal(playerCalls[0]?.clientName, '101');
    assert.equal(playerCalls[0]?.visitor, 'CgtTestVisitor');

    // startManualAiCaptions sends workerCount=2 (even on 15m video) and pre-transcribes torrent fragments while paused
    startManualAiCaptions({ player, videoId: 'pausedTor1', userLang: 'es', doc, win });
    const startCmd = cmds.find(c => c.action === 'start');
    assert.equal(startCmd?.workerCount, 2);
    assert.equal(startCmd?.asrEngine, 'turbo');

    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'ack', videoId: 'pausedTor1' } }));
    await new Promise(r => setTimeout(r, 60));

    const segCmds = cmds.filter(c => c.action === 'transcribe_segment');
    assert.equal(segCmds.length, 2);
    assert.deepEqual(segCmds.map(c => c.workerIndex).sort(), [0, 1]);
    assert.deepEqual(segCmds.map(c => c.validStartSec).sort((a, b) => a - b), [0, 5]);
    assert.ok(rangeRequests.some(u => u.includes('range=88-187')));
    assert.ok(rangeRequests.some(u => u.includes('range=188-307')));

    clearFallbackCaptions(doc, win);
});

test('instant AI captions show provisional cues immediately while local model loads, upgrade seamlessly via partial/final SRT, and reuse silent background pre-transcription', async () => {
    assert.equal(formatAsrEngineLabel('turbo'), 'Whisper Turbo');
    assert.equal(formatAsrEngineLabel('parakeet'), 'Parakeet v3');
    assert.equal(formatAsrEngineLabel('small'), 'Whisper Small');

    const elements = new Map();
    const cmds = [];
    const listeners = new Map();
    const mk = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        remove() { if (this.id) elements.delete(this.id); },
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    const videoEl = { ...mk('video'), currentTime: 2, duration: 25, paused: false, ended: false };
    const player = {
        ...mk('div'),
        id: 'movie_player',
        clientWidth: 960,
        clientHeight: 540,
        getDuration: () => 25,
        getVideoData: () => ({ video_id: 'instVid001' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            if (sel === '#supratube-ai-corner-box') return elements.get('supratube-ai-corner-box') || null;
            return null;
        },
        querySelectorAll: () => []
    };
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1', supratubeSettings: JSON.stringify({ asrEngine: 'parakeet', aiAudioLang: 'auto' }) }, setAttribute() {}, removeAttribute() {} },
        head: mk('head'),
        createElement: tag => mk(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const mseSegs = [
        { seq: 1, videoId: 'instVid001', startSec: 0, endSec: 5, mimeType: 'audio/mp4', initSeg: new Uint8Array([1]), bytes: new Uint8Array([2]) }
    ];
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=instVid001', pathname: '/watch' },
        CustomEvent: FakeCustomEvent,
        __supratubeAudioTap: { installed: true, getSegments: vid => (vid === 'instVid001' ? mseSegs : []) },
        AudioContext: class {
            async decodeAudioData() {
                return { numberOfChannels: 1, sampleRate: 16000, length: 16000 * 5, getChannelData: () => new Float32Array(16000 * 5) };
            }
            close() {}
        },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) {
            if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev);
        },
        setTimeout,
        clearTimeout
    };

    // Part A: Silent background pre-transcription populates AI cache WITHOUT showing overlay or activating fallback flags
    const bgOk = startBackgroundAiPretranscribe({ player, videoId: 'instVid001', userLang: 'es', asrEngine: 'parakeet', doc, win });
    assert.equal(bgOk, true);
    assert.equal(isFallbackCaptionsActive(win, 'instVid001'), false);
    assert.equal(elements.get('supratube-fallback-captions'), undefined);
    const bgStart = cmds.find(c => c.action === 'start');
    assert.equal(bgStart?.workerCount, 1);
    assert.equal(bgStart?.asrEngine, 'parakeet');

    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'ack', videoId: 'instVid001' } }));
    await new Promise(r => setTimeout(r, 25));
    const bgSeg = cmds.find(c => c.action === 'transcribe_segment');
    assert.ok(bgSeg);

    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: {
            kind: 'srt_segment',
            videoId: 'instVid001',
            segId: bgSeg.segId,
            validStartSec: 0,
            validEndSec: 5,
            cues: [{ start: 0, end: 5, text: 'Subtítulo listo desde segundo plano.' }]
        }
    }));

    // Activating [IA] now renders the pre-transcribed cue at t=2s IMMEDIATELY (0ms)!
    const iaOk = startManualAiCaptions({ player, videoId: 'instVid001', userLang: 'es', asrEngine: 'parakeet', doc, win });
    assert.equal(iaOk, true);
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'Subtítulo listo desde segundo plano.');
    clearFallbackCaptions(doc, win);
    stopBackgroundAiPretranscribe(win);

    // Part B: When cache is cold (model still loading at 25%), provisional captions render immediately and stay out of aiSrtByVid
    cmds.length = 0;
    const coldVid = 'instCold02';
    videoEl.currentTime = 2;
    player.getVideoData = () => ({ video_id: coldVid });
    win.location.href = `https://www.youtube.com/watch?v=${coldVid}`;
    win.__supratubeAudioTap.getSegments = vid => (vid === coldVid ? [{ seq: 1, videoId: coldVid, startSec: 0, endSec: 5, mimeType: 'audio/mp4', initSeg: new Uint8Array([1]), bytes: new Uint8Array([2]) }] : []);
    win.__supratubeTtState = {
        originCuesByVid: new Map([[coldVid, { lang: 'es', cues: [{ start: 0, end: 6, text: 'Subtítulo provisional al instante.' }] }]]),
        cuesByVid: new Map(),
        onFailureCallbacks: new Map()
    };

    startBackgroundAiPretranscribe({ player, videoId: coldVid, userLang: 'en', asrEngine: 'small', doc, win });
    cmds.length = 0;
    startManualAiCaptions({ player, videoId: coldVid, userLang: 'es', asrEngine: 'small', doc, win, requestFn: async () => ({ status: 500, text: '' }) });
    // Promoting background pre-transcribe to manual [IA] never dispatches a transient stop that aborts an in-flight model load:
    assert.equal(cmds.some(c => c.action === 'stop'), false);
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'progress', videoId: coldVid, pct: 25 } }));
    await new Promise(r => setTimeout(r, 30));

    // Provisional cue is visible IMMEDIATELY, so the corner banner transitions right away to the config hint (never showing "Cargando..." over live captions):
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'Subtítulo provisional al instante.');
    assert.match(elements.get('supratube-ai-corner-box')?.children[0]?.textContent || '', /Haz clic en ⚙ para acceder a la configuración\./);
    assert.doesNotMatch(elements.get('supratube-ai-corner-box')?.children[0]?.textContent || '', /Whisper Small \(25%\)/);
    // Provisional cues must NEVER pollute permanent AI SRT cache:
    assert.equal(win.__supratubeFallbackCtrl.aiSrtByVid.get(`${coldVid}:es:small:auto`)?.cues?.length, 0);

    // Partial local AI srt_segment replaces provisional cue cleanly!
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'ack', videoId: coldVid } }));
    await new Promise(r => setTimeout(r, 25));
    const coldSeg = cmds.find(c => c.action === 'transcribe_segment');
    assert.equal(coldSeg?.fastFirst, true);
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: {
            kind: 'srt_segment',
            partial: true,
            videoId: coldVid,
            segId: coldSeg.segId,
            cues: [{ start: 0, end: 4, text: 'Primer tramo local con Whisper Small.' }]
        }
    }));
    assert.equal(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'Primer tramo local con Whisper Small.');
    assert.equal(win.__supratubeFallbackCtrl.aiSrtByVid.get(`${coldVid}:es:small:auto`)?.doneRanges?.length, 0);

    clearFallbackCaptions(doc, win);
});

test('Watch left-aligned upward roll-up carousel, finite loading banner, and long-video playhead priority work cleanly', async () => {
    // 1. wrapIntoRollupLines & resolveRollupCueDisplay roll Line 0 -> top and reveal Line 1 progressively word-by-word:
    const cues = [
        { start: 0.0, end: 2.0, text: 'un sentido y hoy lo puedes descubrir' },
        { start: 2.0, end: 4.0, text: 'por eso cantamos fuerte ahora' },
        { start: 4.0, end: 6.0, text: 'en este gran concierto' }
    ];
    assert.deepEqual(wrapIntoRollupLines('un sentido y hoy lo puedes descubrir', 40), ['un sentido y hoy lo puedes descubrir']);
    const d0 = resolveRollupCueDisplay(cues, 0.5, { maxLineChars: 40, progressive: true });
    assert.equal(d0.text, 'un sentido y hoy lo puedes descubrir');
    const d1Start = resolveRollupCueDisplay(cues, 2.05, { maxLineChars: 40, progressive: true });
    assert.equal(d1Start.text, 'un sentido y hoy lo puedes descubrir\npor');
    assert.notEqual(d1Start.rollKey, d0.rollKey);
    const d1Mid = resolveRollupCueDisplay(cues, 2.9, { maxLineChars: 40, progressive: true });
    assert.match(d1Mid.text, /^un sentido y hoy lo puedes descubrir\npor eso cantamos/);
    assert.equal(d1Mid.rollKey, d1Start.rollKey);
    const d2Start = resolveRollupCueDisplay(cues, 4.05, { maxLineChars: 40, progressive: true });
    assert.equal(d2Start.text, 'por eso cantamos fuerte ahora\nen');
    assert.notEqual(d2Start.rollKey, d1Start.rollKey);

    // 2. renderOverlayCaptionLines triggers upward roll-up animation ONLY when rollKey advances (not on word growth within row 1):
    const animCalls = [];
    const mkSpan = tag => ({
        tagName: String(tag).toUpperCase(),
        nodeType: 1,
        className: '',
        textContent: '',
        style: {},
        children: [],
        get firstChild() { return this.children[0] || null; },
        appendChild(c) { if (c && !c.isText) this.children.push(c); return c; },
        removeChild(c) { const idx = this.children.indexOf(c); if (idx >= 0) this.children.splice(idx, 1); },
        animate(kf, opts) { animCalls.push({ kf, opts }); }
    });
    const fakeDoc = { createElement: t => mkSpan(t), createTextNode: txt => ({ isText: true, textContent: txt }) };
    const segNode = mkSpan('span');
    renderOverlayCaptionLines(segNode, d0.text, fakeDoc, { isShorts: false, align: 'left', rollKey: d0.rollKey });
    assert.equal(animCalls.length, 0);
    renderOverlayCaptionLines(segNode, d1Start.text, fakeDoc, { isShorts: false, align: 'left', rollKey: d1Start.rollKey });
    assert.equal(animCalls.length, 1);
    assert.equal(animCalls[0].kf[0].transform, 'translateY(1.32em)');
    renderOverlayCaptionLines(segNode, d1Mid.text, fakeDoc, { isShorts: false, align: 'left', rollKey: d1Mid.rollKey });
    assert.equal(animCalls.length, 1); // no redundant bounce during progressive word reveal!
    renderOverlayCaptionLines(segNode, d2Start.text, fakeDoc, { isShorts: false, align: 'left', rollKey: d2Start.rollKey });
    assert.equal(animCalls.length, 2);

    // 3. Long video (120 segments = 20m) pairs Worker 0 & Worker 1 adjacent to playhead instead of jumping 10 minutes ahead:
    const longSegs = Array.from({ length: 120 }, (_, i) => ({ seq: i + 1, startSec: i * 10, endSec: (i + 1) * 10 }));
    const longPart = partitionSegmentsForParallelWorkers(longSegs, [], 35, new Set(), { workerCount: 2 });
    assert.equal(longPart.workerNexts[0]?.seq, 4); // 30..40s
    assert.equal(longPart.workerNexts[1]?.seq, 5); // 40..50s (right next to playhead!)

    // 4. Long-video provisional transcript translates ONLY 1 playhead batch (never 20+ sequential batches) and terminates loading notice on ready/empty srt_segment:
    const elements = new Map();
    const listeners = new Map();
    const mk = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        remove() { if (this.id) elements.delete(this.id); },
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    const videoEl = { ...mk('video'), currentTime: 10, duration: 2213, paused: false, ended: false };
    const player = {
        ...mk('div'),
        id: 'movie_player',
        clientWidth: 960,
        clientHeight: 540,
        getDuration: () => 2213,
        getVideoData: () => ({ video_id: 'longVid001' }),
        querySelector: sel => {
            if (sel === 'video') return videoEl;
            if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
            if (sel === '#supratube-ai-corner-box') return elements.get('supratube-ai-corner-box') || null;
            return null;
        },
        querySelectorAll: () => []
    };
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1', supratubeSettings: JSON.stringify({ asrEngine: 'turbo' }) }, setAttribute() {}, removeAttribute() {} },
        head: mk('head'),
        createElement: tag => mk(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const longCues = Array.from({ length: 500 }, (_, i) => ({ start: i * 4, end: i * 4 + 3.5, text: `English lyric line ${i}` }));
    let gtxCalls = 0;
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=longVid001', pathname: '/watch' },
        CustomEvent: FakeCustomEvent,
        __supratubeTtState: {
            originCuesByVid: new Map([['longVid001', { lang: 'en', cues: longCues }]]),
            cuesByVid: new Map(),
            onFailureCallbacks: new Map()
        },
        __supratubeAudioTap: { installed: true, getSegments: () => [] },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) { for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev); },
        setTimeout,
        clearTimeout
    };

    startManualAiCaptions({
        player,
        videoId: 'longVid001',
        userLang: 'es',
        doc,
        win,
        requestFn: async (url, opts) => {
            if (String(url).includes('translate.googleapis.com')) {
                gtxCalls++;
                const rawBody = String(opts?.body || '');
                const q = decodeURIComponent((rawBody.match(/q=([^&]*)/)?.[1] || '').replace(/\+/g, ' '));
                const lines = q.split('\n');
                return {
                    status: 200,
                    text: JSON.stringify({
                        sentences: lines.map((l, idx) => ({ trans: `Trad: ${l}${idx < lines.length - 1 ? '\n' : ''}` }))
                    })
                };
            }
            return { status: 404, text: '' };
        }
    });
    await new Promise(r => setTimeout(r, 40));
    assert.equal(gtxCalls, 1, `expected only 1 playhead translation batch on 500-cue video, got ${gtxCalls}`);

    // Because provisional translated subtitles are already active on screen at t=10s, progress events do NOT overwrite the corner banner with "Cargando...":
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'progress', videoId: 'longVid001', pct: 80 } }));
    assert.match(elements.get('supratube-ai-corner-box')?.children[0]?.textContent || '', /Haz clic en ⚙ para acceder a la configuración\./);
    assert.doesNotMatch(elements.get('supratube-ai-corner-box')?.children[0]?.textContent || '', /Whisper Turbo \(80%\)/);
    assert.ok(win.__supratubeFallbackCtrl.cornerTimer !== null);

    clearFallbackCaptions(doc, win);

    // On a truly uncaptioned cold video (no provisional track at all), "Cargando..." shows during download and transitions cleanly on empty srt_segment:
    player.getVideoData = () => ({ video_id: 'noProvVid02' });
    win.location.href = 'https://www.youtube.com/watch?v=noProvVid02';
    startManualAiCaptions({
        player,
        videoId: 'noProvVid02',
        userLang: 'es',
        doc,
        win,
        requestFn: async () => ({ status: 404, text: '' })
    });
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'progress', videoId: 'noProvVid02', pct: 80 } }));
    assert.match(elements.get('supratube-ai-corner-box')?.children[0]?.textContent || '', /Whisper Turbo \(80%\)/);

    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'srt_segment', videoId: 'noProvVid02', segId: '100001:0.00', validStartSec: 0, validEndSec: 10, cues: [] }
    }));
    assert.match(elements.get('supratube-ai-corner-box')?.children[0]?.textContent || '', /Haz clic en ⚙ para acceder a la configuración\./);
    assert.ok(win.__supratubeFallbackCtrl.cornerTimer !== null);

    clearFallbackCaptions(doc, win);
});

test('real-time sync uses acoustic word timestamps, leadSec offset, word preservation in mergeSrtSegmentCues, and streamPartials near playhead', async () => {
    const timedCues = [
        {
            start: 0.5,
            end: 2.0,
            text: 'Primera frase lista',
            words: [
                { w: 'Primera', s: 0.5, e: 0.9 },
                { w: 'frase', s: 0.95, e: 1.4 },
                { w: 'lista', s: 1.45, e: 2.0 }
            ]
        },
        {
            start: 2.2,
            end: 4.5,
            text: 'ahora digo esto rápido',
            words: [
                { w: 'ahora', s: 2.2, e: 2.5 },
                { w: 'digo', s: 2.6, e: 2.9 },
                { w: 'esto', s: 3.1, e: 3.6 },
                { w: 'rápido', s: 3.7, e: 4.4 }
            ]
        }
    ];
    // Without lead: at t=2.98s, 'esto' (s=3.10) has not started yet
    assert.equal(resolveRollupCueDisplay(timedCues, 2.98, { leadSec: 0 }).text, 'Primera frase lista\nahora digo');
    // With 0.14s perceptual lead-in while playing (effective t=3.12s): 'esto' appears right on beat
    assert.equal(resolveRollupCueDisplay(timedCues, 2.98, { leadSec: 0.14 }).text, 'Primera frase lista\nahora digo esto');

    // mergeSrtSegmentCues preserves words and trims dropped boundary words cleanly:
    const mergedWithWords = mergeSrtSegmentCues(
        [{ start: 0, end: 2.1, text: 'uno dos', words: [{ w: 'uno', s: 0, e: 1 }, { w: 'dos', s: 1, e: 2.1 }] }],
        2.0,
        5.0,
        [{ start: 1.5, end: 4.0, text: 'dos tres cuatro', words: [{ w: 'dos', s: 1.5, e: 2.0 }, { w: 'tres', s: 2.2, e: 3.0 }, { w: 'cuatro', s: 3.1, e: 4.0 }] }]
    );
    assert.equal(mergedWithWords[1].text, 'tres cuatro');
    assert.deepEqual(mergedWithWords[1].words.map(x => x.w), ['tres', 'cuatro']);

    // Playhead-adjacent job inside startManualAiCaptions sets streamPartials=true:
    const coldSegLook = { seq: 1, startSec: 0, endSec: 6, isDirectPcm: true, pcm16Slice: new Int16Array(16000) };
    const cmds = [];
    const listeners = new Map();
    const mk = tag => ({ tagName: String(tag).toUpperCase(), style: {}, children: [], appendChild() {}, remove() {}, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, addEventListener() {}, removeEventListener() {} });
    const videoEl = { ...mk('video'), currentTime: 1, duration: 30, paused: false, ended: false };
    const player = { ...mk('div'), id: 'movie_player', clientWidth: 960, clientHeight: 540, getVideoData: () => ({ video_id: 'rtVid001' }), querySelector: sel => (sel === 'video' ? videoEl : null), querySelectorAll: () => [] };
    const doc = { documentElement: { dataset: { supratubeWhisperBridge: '1' }, setAttribute() {}, removeAttribute() {} }, head: mk('head'), createElement: tag => mk(tag), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=rtVid001', pathname: '/watch' },
        CustomEvent: FakeCustomEvent,
        __supratubeAudioTap: { installed: true, getSegments: () => [coldSegLook] },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) { if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail); for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev); },
        setTimeout,
        clearTimeout
    };
    startManualAiCaptions({ player, videoId: 'rtVid001', userLang: 'es', doc, win });
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'ack', videoId: 'rtVid001' } }));
    await new Promise(r => setTimeout(r, 20));
    const segCmd = cmds.find(c => c.action === 'transcribe_segment');
    assert.equal(segCmd?.streamPartials, true);
    clearFallbackCaptions(doc, win);
});

test('v1.0.19 eliminates AI/provisional flip-flops, stabilizes timestamp rollKey, reveals acoustic Line-0 words, and throttles unchanged render ticks', async () => {
    // 1. Acoustic cues on Line 0 reveal progressively word-by-word AND hold cleanly across <=0.95s gaps without resurrection:
    const timed = [
        {
            start: 1.0,
            end: 2.2,
            text: 'Hola mundo hoy',
            words: [
                { w: 'Hola', s: 1.0, e: 1.3 },
                { w: 'mundo', s: 1.35, e: 1.75 },
                { w: 'hoy', s: 1.8, e: 2.2 }
            ]
        },
        {
            start: 2.9,
            end: 4.2,
            text: 'seguimos con todo',
            words: [
                { w: 'seguimos', s: 2.9, e: 3.3 },
                { w: 'con', s: 3.35, e: 3.65 },
                { w: 'todo', s: 3.7, e: 4.2 }
            ]
        }
    ];
    assert.equal(resolveRollupCueDisplay(timed, 1.05, { progressive: true }).text, 'Hola');
    assert.equal(resolveRollupCueDisplay(timed, 1.45, { progressive: true }).text, 'Hola mundo');
    // At t=2.55s (inside 0.7s inter-phrase gap): Line 0 stays smoothly held instead of blinking out and resurrecting!
    assert.equal(resolveRollupCueDisplay(timed, 2.55, { progressive: true }).text, 'Hola mundo hoy');
    const rkOriginal = resolveRollupCueDisplay(timed, 3.0, { progressive: true }).rollKey;
    const prepended = [{ start: 0.0, end: 0.5, text: 'Intro.', words: [{ w: 'Intro.', s: 0.0, e: 0.5 }] }, ...timed];
    assert.equal(resolveRollupCueDisplay(prepended, 3.0, { progressive: true }).rollKey, rkOriginal);

    // 2. Partial AI coveredEndSec prevents flip-flopping back to provisional cues during 0.4s breath gaps + zero-reflow fast path skips clientWidth reads:
    const elements = new Map();
    const listeners = new Map();
    let clientWidthReads = 0;
    const mk = tag => ({
        tagName: String(tag).toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        children: [],
        style: {},
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        remove() { if (this.id) elements.delete(this.id); },
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        addEventListener() {},
        removeEventListener() {}
    });
    const vidHandlers = {};
    const videoEl = {
        ...mk('video'),
        currentTime: 0.5,
        duration: 30,
        paused: false,
        ended: false,
        addEventListener(ev, fn) { (vidHandlers[ev] ||= []).push(fn); },
        removeEventListener(ev, fn) { vidHandlers[ev] = (vidHandlers[ev] || []).filter(f => f !== fn); }
    };
    const player = {
        ...mk('div'),
        id: 'movie_player',
        get clientWidth() { clientWidthReads++; return 960; },
        clientHeight: 540,
        getVideoData: () => ({ video_id: 'noFlipVid1' }),
        querySelector: sel => (sel === 'video' ? videoEl : (sel === '#supratube-fallback-captions' ? (elements.get('supratube-fallback-captions') || null) : null)),
        querySelectorAll: () => []
    };
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1' }, setAttribute() {}, removeAttribute() {} },
        head: mk('head'),
        createElement: tag => mk(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=noFlipVid1', pathname: '/watch' },
        CustomEvent: FakeCustomEvent,
        __supratubeTtState: {
            cuesByVid: new Map([['noFlipVid1', { lang: 'es', cues: [{ start: 0.0, end: 6.0, text: 'PROVISIONAL NO DEBE VOLVER' }] }]]),
            originCuesByVid: new Map(),
            onFailureCallbacks: new Map()
        },
        __supratubeAudioTap: { installed: true, getSegments: () => [] },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) { for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev); },
        setTimeout,
        clearTimeout
    };

    startManualAiCaptions({ player, videoId: 'noFlipVid1', userLang: 'es', doc, win });
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: {
            kind: 'srt_segment',
            partial: true,
            videoId: 'noFlipVid1',
            segId: '1:0.00',
            validStartSec: 0,
            validEndSec: 10,
            coveredEndSec: 4.5,
            cues: [{ start: 0.2, end: 1.8, text: 'Tramo IA local.' }]
        }
    }));

    // At t=3.2s (after cue end 1.8s, inside coveredEndSec 4.5s breath gap), overlay MUST NOT flip-flop back to provisional text!
    videoEl.currentTime = 3.2;
    const readsBefore = clientWidthReads;
    win.__supratubeFallbackCtrl.tickFallbackLoop?.();
    assert.notEqual(elements.get('supratube-fallback-captions')?.children[0]?.textContent, 'PROVISIONAL NO DEBE VOLVER');

    // Repeated timeupdate frames with unchanged display must not trigger repeated DOM layout reads/reflows
    const readsAfterTick = clientWidthReads;
    assert.ok(readsAfterTick >= readsBefore);
    videoEl.currentTime = 3.24;
    for (let k = 0; k < 5; k++) {
        for (const fn of (vidHandlers.timeupdate || [])) fn();
    }
    assert.equal(clientWidthReads, readsAfterTick, 'timeupdate fast path must skip repeated player.clientWidth reflows within 500ms');
    clearFallbackCaptions(doc, win);
});

test('v1.0.20 shows YouTube-style [IA] hover tooltip with A key badge, toggles via keyboard shortcut A, and jumps carousel immediately on first word of next line', () => {
    assert.equal(IA_SHORTCUT_KEY, 'a');

    // 1. Hover tooltip pill + keyboard shortcut 'A' (ignoring inputs/modifiers) without altering ccBtn parentElement child count:
    const elements = new Map();
    const docListeners = {};
    const winListeners = {};
    const makeNode = tag => {
        const listeners = {};
        const attrs = {};
        return {
            tagName: String(tag).toUpperCase(),
            id: '',
            className: '',
            textContent: '',
            style: {},
            children: [],
            parentElement: null,
            setAttribute(k, v) { attrs[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
            hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
            removeAttribute(k) { delete attrs[k]; },
            appendChild(c) {
                c.parentElement = this;
                this.children.push(c);
                if (c.id) elements.set(c.id, c);
                return c;
            },
            insertBefore(c, ref) {
                c.parentElement = this;
                const idx = ref ? this.children.indexOf(ref) : -1;
                if (idx >= 0) this.children.splice(idx, 0, c);
                else this.children.push(c);
                if (c.id) elements.set(c.id, c);
                return c;
            },
            replaceChildren() { this.children = []; },
            remove() {
                if (this.parentElement) {
                    this.parentElement.children = this.parentElement.children.filter(x => x !== this);
                }
                if (this.id) elements.delete(this.id);
            },
            querySelector(sel) {
                if (sel.startsWith('.')) {
                    const cls = sel.slice(1);
                    for (const ch of this.children) {
                        if (String(ch.className || '').split(/\s+/).includes(cls)) return ch;
                        const nested = ch.querySelector?.(sel);
                        if (nested) return nested;
                    }
                    return null;
                }
                if (sel.startsWith('#')) return elements.get(sel.slice(1)) || null;
                return this.children.find(ch => ch.tagName === sel.toUpperCase()) || null;
            },
            querySelectorAll: () => [],
            addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
            dispatch(ev, detail = {}) { for (const fn of (listeners[ev] || [])) fn(detail); }
        };
    };

    const controlsRoot = makeNode('div');
    controlsRoot.className = 'ytp-right-controls';
    const leftGroup = makeNode('div');
    const ccBtn = makeNode('button');
    ccBtn.className = 'ytp-subtitles-button ytp-button';
    ccBtn.closest = sel => (sel === '.ytp-right-controls' ? controlsRoot : null);
    leftGroup.appendChild(ccBtn);
    controlsRoot.appendChild(leftGroup);

    const player = makeNode('div');
    player.id = 'movie_player';
    player.getBoundingClientRect = () => ({ left: 0, top: 0, width: 960, height: 540, bottom: 540 });
    player.appendChild(controlsRoot);
    const ytTooltip = makeNode('div');
    ytTooltip.className = 'ytp-tooltip';
    player.appendChild(ytTooltip);

    const doc = {
        head: makeNode('head'),
        documentElement: { dataset: {} },
        activeElement: null,
        createElement: tag => makeNode(tag),
        createElementNS: (_ns, tag) => makeNode(tag),
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === '.ytp-subtitles-button' ? ccBtn : elements.get(sel.replace(/^#/, '')) || null),
        querySelectorAll: sel => (sel.includes('supratube-ia') ? [...elements.values()].filter(e => e.id?.startsWith('supratube-ia')) : []),
        addEventListener(ev, fn) { (docListeners[ev] ||= []).push(fn); }
    };
    const win = {
        location: { href: 'https://www.youtube.com/watch?v=wb1935', pathname: '/watch' },
        addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); }
    };

    let toggles = 0;
    let fakeActive = false;
    const iaBtn = ensureAiSubtitleButton({
        player,
        doc,
        win,
        enabled: true,
        onToggle: () => {
            toggles++;
            fakeActive = !fakeActive;
            iaBtn.setAttribute('data-active', fakeActive ? '1' : '0');
            if (fakeActive) {
                win.__supratubeFallbackCtrl.whisperVid = 'wb1935';
                win.__supratubeFallbackCtrl.activeVid = 'wb1935';
            } else {
                win.__supratubeFallbackCtrl.whisperVid = null;
                win.__supratubeFallbackCtrl.activeVid = null;
            }
            iaBtn.dispatch('mouseenter');
        }
    });
    assert.ok(iaBtn);
    assert.equal(leftGroup.children.length, 2, 'tooltip pill must mount inside player without inflating controls group');
    assert.equal(iaBtn.getAttribute('aria-keyshortcuts'), 'a');
    assert.equal(iaBtn.getAttribute('title'), null);

    const tip = doc.getElementById('supratube-ia-tooltip');
    assert.ok(tip);
    assert.equal(tip.getAttribute('data-visible'), '0');
    assert.equal(tip.style.display, 'none');

    iaBtn.getBoundingClientRect = () => ({ left: 740, top: 492, width: 48, height: 48, bottom: 540 });
    iaBtn.dispatch('mouseenter');
    assert.equal(tip.getAttribute('data-visible'), '1');
    assert.equal(tip.style.display, 'inline-flex');
    assert.equal(tip.children[0]?.textContent, 'Subtítulos IA');
    assert.equal(tip.children[1]?.textContent, 'A');
    assert.equal(ytTooltip.style.opacity, '0');

    // Pressing 'a' or 'A' toggles AI captions and updates live tooltip label; typing in input/Ctrl+a must NOT toggle!
    const sendKey = (key, extra = {}) => {
        let prevented = false;
        let stopped = false;
        const ev = {
            key,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            shiftKey: false,
            defaultPrevented: false,
            repeat: false,
            target: player,
            preventDefault() { prevented = true; },
            stopPropagation() { stopped = true; },
            ...extra
        };
        for (const fn of (winListeners.keydown || [])) fn(ev);
        return { prevented, stopped };
    };

    assert.equal(sendKey('a', { ctrlKey: true }).prevented, false);
    assert.equal(sendKey('a', { target: { tagName: 'INPUT' } }).prevented, false);
    assert.equal(sendKey('a', { target: { isContentEditable: true } }).prevented, false);
    assert.equal(toggles, 0);

    const k1 = sendKey('a');
    assert.equal(k1.prevented, true);
    assert.equal(toggles, 1);
    assert.equal(tip.children[0]?.textContent, 'Subtítulos IA');

    // Clicking the [IA] button toggles and hides the hover tooltip immediately (never leaves a deactivate box on screen)
    iaBtn.dispatch('click');
    assert.equal(tip.getAttribute('data-visible'), '0');
    assert.equal(tip.style.display, 'none');
    assert.equal(toggles, 2);

    const k2 = sendKey('A');
    assert.equal(k2.prevented, true);
    assert.equal(toggles, 3);
    assert.equal(tip.children[0]?.textContent, 'Subtítulos IA');

    iaBtn.dispatch('mouseleave');
    assert.equal(tip.getAttribute('data-visible'), '0');
    assert.equal(tip.style.display, 'none');
    assert.equal(ytTooltip.style.opacity, '');

    removeAiSubtitleButtons(doc);
    assert.equal(doc.getElementById('supratube-ia-tooltip'), null);

    // 2. Warner Bros 19:35 overlapping rolling cues jump immediately on first word ("Primero") without waiting for old row duration to expire:
    const wbJson3 = parseJson3Cues({
        events: [
            {
                tStartMs: 1170200,
                dDurationMs: 5100,
                segs: [{ utf8: 'evidente, mover la fecha. El estreno se' }]
            },
            {
                tStartMs: 1172600,
                dDurationMs: 5000,
                segs: [{ utf8: 'mantuvo en el 17 de noviembre. ¿Por qué?' }]
            },
            {
                tStartMs: 1174900,
                dDurationMs: 4800,
                segs: [
                    { utf8: 'Primero ', tOffsetMs: 0 },
                    { utf8: 'por ', tOffsetMs: 360 },
                    { utf8: 'esa ', tOffsetMs: 520 },
                    { utf8: 'vieja ', tOffsetMs: 740 },
                    { utf8: 'obsesión. ', tOffsetMs: 1100 },
                    { utf8: 'Warner', tOffsetMs: 1650 }
                ]
            }
        ]
    });
    assert.equal(wbJson3[0].end, 1172.6);
    assert.equal(wbJson3[1].end, 1174.9);
    assert.equal(wbJson3[2].words?.length, 6);
    assert.equal(wbJson3[2].words[0].w, 'Primero');
    assert.equal(wbJson3[2].words[0].s, 1174.9);

    // Even when passed overlapping durations directly, resolveRollupCueDisplay jumps immediately at t=1174.92 (1 word of new line!):
    const rawOverlapCues = [
        { start: 1170.2, end: 1175.3, text: 'evidente, mover la fecha. El estreno se' },
        { start: 1172.6, end: 1177.6, text: 'mantuvo en el 17 de noviembre. ¿Por qué?' },
        {
            start: 1174.9,
            end: 1179.7,
            text: 'Primero por esa vieja obsesión. Warner',
            words: [
                { w: 'Primero', s: 1174.9, e: 1175.26 },
                { w: 'por', s: 1175.26, e: 1175.42 },
                { w: 'esa', s: 1175.42, e: 1175.64 },
                { w: 'vieja', s: 1175.64, e: 1176.0 },
                { w: 'obsesión.', s: 1176.0, e: 1176.55 },
                { w: 'Warner', s: 1176.55, e: 1177.2 }
            ]
        }
    ];
    assert.equal(
        resolveRollupCueDisplay(rawOverlapCues, 1174.92, { maxLineChars: 40, progressive: true }).text,
        'mantuvo en el 17 de noviembre. ¿Por qué?\nPrimero'
    );
    assert.equal(
        resolveRollupCueDisplay(rawOverlapCues, 1175.66, { maxLineChars: 40, progressive: true }).text,
        'mantuvo en el 17 de noviembre. ¿Por qué?\nPrimero por esa vieja'
    );
});

test('wrapIntoRollupLines splits spaceless CJK lines cleanly and formatAsrEngineLabel supports all 8 ASR engines', () => {
    assert.equal(formatAsrEngineLabel('turbo'), 'Whisper Turbo');
    assert.equal(formatAsrEngineLabel('large-v3'), 'Whisper Large v3');
    assert.equal(formatAsrEngineLabel('medium'), 'Whisper Medium');
    assert.equal(formatAsrEngineLabel('large-v2'), 'Whisper Large v2');
    assert.equal(formatAsrEngineLabel('small'), 'Whisper Small');
    assert.equal(formatAsrEngineLabel('base'), 'Whisper Base');
    assert.equal(formatAsrEngineLabel('tiny'), 'Whisper Tiny');
    assert.equal(formatAsrEngineLabel('parakeet'), 'Parakeet v3');

    const jaLines = wrapIntoRollupLines('今回はハンガーゲームを再現しました！十二チームが二十五万ドルのために戦います！', 40);
    assert.ok(jaLines.length >= 2);
    assert.ok(jaLines.every(l => l.length <= 25));
    assert.equal(jaLines.join(''), '今回はハンガーゲームを再現しました！十二チームが二十五万ドルのために戦います！');
});

test('resolveAiTranslatePrefs toggles translation off (none/raw) or resolves selected target language', () => {
    const fakeDocRaw = {
        documentElement: {
            dataset: {
                supratubeSettings: JSON.stringify({ aiTranslate: false, aiTranslateLang: 'ru' })
            }
        }
    };
    assert.deepEqual(resolveAiTranslatePrefs(fakeDocRaw, { userLang: 'es' }), {
        translateEnabled: false,
        translateLang: 'ru',
        targetLang: 'none',
        cacheTag: 'raw'
    });

    const fakeDocAuto = {
        documentElement: {
            dataset: {
                supratubeSettings: JSON.stringify({ aiTranslate: true, aiTranslateLang: 'auto' })
            }
        }
    };
    assert.deepEqual(resolveAiTranslatePrefs(fakeDocAuto, { userLang: 'es-419' }), {
        translateEnabled: true,
        translateLang: 'auto',
        targetLang: 'es',
        cacheTag: 'es'
    });

    assert.deepEqual(resolveAiTranslatePrefs(fakeDocRaw, { aiTranslate: true, aiTranslateLang: 'ja', userLang: 'es' }), {
        translateEnabled: true,
        translateLang: 'ja',
        targetLang: 'ja',
        cacheTag: 'ja'
    });
});

test('resolveAsrEngineChoice resolves auto to top-scoring engine for user native language', () => {
    assert.equal(resolveAsrEngineChoice('auto', 'ja'), 'medium');
    assert.equal(resolveAsrEngineChoice('auto', 'en'), 'large-v3');
    assert.equal(resolveAsrEngineChoice('auto', 'zh-CN'), 'large-v3');
    assert.equal(resolveAsrEngineChoice('auto', 'es-419'), 'turbo');
    assert.equal(resolveAsrEngineChoice('auto', 'ru'), 'turbo');
    assert.equal(resolveAsrEngineChoice('', 'ja'), 'medium');
    assert.equal(resolveAsrEngineChoice('small', 'ja'), 'small');
});

test('restartActiveAiCaptionsIfRunning keeps IA button active with red underline, skips transient stop, and notifies model change', async () => {
    const elements = new Map();
    const listeners = new Map();
    const cmds = [];
    const attrsMap = el => {
        if (!el._attrs) el._attrs = new Map();
        return el._attrs;
    };
    const mk = tag => {
        const el = {
            tagName: String(tag).toUpperCase(),
            nodeType: 1,
            id: '',
            className: '',
            textContent: '',
            children: [],
            style: {},
            parentElement: null,
            nextSibling: null,
            get firstChild() { return this.children[0] || null; },
            setAttribute(k, v) {
                attrsMap(this).set(k, String(v));
                if (k === 'id') {
                    this.id = String(v);
                    elements.set(this.id, this);
                }
            },
            getAttribute(k) { return attrsMap(this).has(k) ? attrsMap(this).get(k) : null; },
            removeAttribute(k) { attrsMap(this).delete(k); },
            closest(sel) {
                let cur = this;
                while (cur) {
                    if (sel === '.ytp-right-controls' && String(cur.className || '').includes('ytp-right-controls')) return cur;
                    cur = cur.parentElement;
                }
                return null;
            },
            appendChild(c) {
                c.parentElement = this;
                this.children.push(c);
                if (c.id) elements.set(c.id, c);
                return c;
            },
            insertBefore(c, ref) {
                c.parentElement = this;
                const oldIdx = this.children.indexOf(c);
                if (oldIdx >= 0) this.children.splice(oldIdx, 1);
                const idx = ref ? this.children.indexOf(ref) : -1;
                if (idx >= 0) this.children.splice(idx, 0, c);
                else this.children.push(c);
                this.children.forEach((ch, i) => { ch.nextSibling = this.children[i + 1] || null; });
                if (c.id) elements.set(c.id, c);
                return c;
            },
            removeChild(c) {
                const idx = this.children.indexOf(c);
                if (idx >= 0) this.children.splice(idx, 1);
                return c;
            },
            replaceChildren(...items) {
                this.children = [];
                items.forEach(it => this.appendChild(it));
            },
            remove() {
                if (this.parentElement?.children) {
                    const idx = this.parentElement.children.indexOf(this);
                    if (idx >= 0) this.parentElement.children.splice(idx, 1);
                }
                if (this.id) elements.delete(this.id);
            },
            querySelector(sel) {
                if (sel.startsWith('#')) return elements.get(sel.slice(1)) || null;
                if (sel === '.ytp-subtitles-button') return ccBtn;
                if (sel === '.ytp-right-controls') return rightControls;
                if (sel === 'video' || sel === 'video.html5-main-video') return videoEl;
                const queue = [...this.children];
                while (queue.length) {
                    const cur = queue.shift();
                    if (sel === '.ytp-subtitles-button-icon' && String(cur.className || '').includes('ytp-subtitles-button-icon')) return cur;
                    if (sel === 'svg' && cur.tagName === 'SVG') return cur;
                    if (sel === 'svg path' && cur.tagName === 'PATH') return cur;
                    if (sel === '.supratube-ia-tooltip-label' && cur.className === 'supratube-ia-tooltip-label') return cur;
                    if (cur.children?.length) queue.push(...cur.children);
                }
                return null;
            },
            querySelectorAll(sel) {
                if (sel.includes('supratube-ia-cc-btn')) {
                    const b = elements.get('supratube-ia-cc-btn');
                    return b ? [b] : [];
                }
                return [];
            },
            addEventListener() {},
            removeEventListener() {}
        };
        return el;
    };

    const head = mk('head');
    const rightControls = mk('div');
    rightControls.className = 'ytp-right-controls';
    const ccBtn = mk('button');
    ccBtn.className = 'ytp-subtitles-button ytp-button';
    rightControls.appendChild(ccBtn);

    const videoEl = mk('video');
    videoEl.currentTime = 4;
    videoEl.duration = 120;
    videoEl.paused = false;

    const vid = 'chgModVid01';
    const player = mk('div');
    player.id = 'movie_player';
    player.clientWidth = 960;
    player.clientHeight = 540;
    player.getDuration = () => 120;
    player.getVideoData = () => ({ video_id: vid });
    player.isSubtitlesOn = () => false;
    player.appendChild(rightControls);
    player.appendChild(videoEl);

    const doc = {
        documentElement: {
            dataset: {
                supratubeWhisperBridge: '1',
                supratubeSettings: JSON.stringify({ asrEngine: 'turbo' })
            },
            setAttribute() {},
            removeAttribute() {},
            appendChild(c) { if (c.id) elements.set(c.id, c); return c; }
        },
        head,
        createElement: tag => mk(tag),
        createElementNS: (_ns, tag) => mk(tag),
        createTextNode: txt => ({ isText: true, nodeType: 3, textContent: txt }),
        getElementById: id => elements.get(id) || null,
        querySelector: sel => player.querySelector(sel),
        querySelectorAll: sel => player.querySelectorAll(sel)
    };
    class FakeCustomEvent { constructor(t, i) { this.type = t; this.detail = i?.detail; } }
    const win = {
        location: { href: `https://www.youtube.com/watch?v=${vid}`, pathname: '/watch' },
        CustomEvent: FakeCustomEvent,
        __supratubeTtState: {
            originCuesByVid: new Map([[vid, { lang: 'es', cues: [{ start: 0, end: 8, text: 'Subtítulo provisional activo.' }] }]]),
            cuesByVid: new Map(),
            onFailureCallbacks: new Map()
        },
        __supratubeAudioTap: { installed: true, getSegments: () => [{ seq: 1, videoId: vid, startSec: 0, endSec: 5, mimeType: 'audio/mp4', initSeg: new Uint8Array([1]), bytes: new Uint8Array([2]) }] },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) {
            if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev);
        },
        setTimeout,
        clearTimeout
    };

    ensureAiSubtitleButton({ player, doc, win, enabled: true, onToggle: () => {} });
    const iaBtn = elements.get('supratube-ia-cc-btn');
    assert.ok(iaBtn);
    const iaCss = elements.get('supratube-ia-cc-style')?.textContent || '';
    assert.match(iaCss, /\.supratube-ia-cc-btn\[data-active="1"\]::after/);
    assert.match(iaCss, /background-color:\s*#f00/);

    startManualAiCaptions({ player, videoId: vid, userLang: 'es', asrEngine: 'turbo', doc, win, requestFn: async () => ({ status: 500, text: '' }) });
    assert.equal(iaBtn.getAttribute('data-active'), '1');
    assert.equal(iaBtn.getAttribute('aria-pressed'), 'true');

    // Simulate popup switching model from Turbo -> Large v3 while [IA] subtitles + provisional track are active:
    cmds.length = 0;
    doc.documentElement.dataset.supratubeSettings = JSON.stringify({ asrEngine: 'large-v3' });
    const restarted = restartActiveAiCaptionsIfRunning({
        player,
        videoId: vid,
        userLang: 'es',
        asrEngine: 'large-v3',
        doc,
        win,
        requestFn: async () => ({ status: 500, text: '' })
    });
    assert.equal(restarted, true);
    assert.equal(iaBtn.getAttribute('data-active'), '1');
    assert.equal(iaBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(iaBtn.querySelector('svg')?.getAttribute('data-ia-mode'), '1');
    assert.equal(cmds.some(c => c.action === 'stop'), false);
    assert.ok(cmds.some(c => c.action === 'start' && c.asrEngine === 'large-v3' && c.forceInit === true));

    // Late progress and provisional updates must NOT overwrite the model change notification:
    const readNodeText = el => (!el ? '' : (el.children?.length ? el.children.map(readNodeText).join('\n') : String(el.textContent || '')));
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'progress', videoId: vid, pct: 35 } }));
    await new Promise(r => setTimeout(r, 30));
    const cornerText = readNodeText(elements.get('supratube-ai-corner-box'));
    assert.match(cornerText, /Motor IA cambiado a Whisper Large v3/);
    assert.doesNotMatch(cornerText, /Haz clic en ⚙/);
    assert.equal(iaBtn.getAttribute('data-active'), '1');

    // Switching back to Automático notifies Automático (Whisper Turbo for es):
    doc.documentElement.dataset.supratubeSettings = JSON.stringify({ asrEngine: 'auto' });
    const restartedAuto = restartActiveAiCaptionsIfRunning({
        player,
        videoId: vid,
        userLang: 'es',
        asrEngine: 'auto',
        doc,
        win,
        requestFn: async () => ({ status: 500, text: '' })
    });
    assert.equal(restartedAuto, true);
    assert.match(readNodeText(elements.get('supratube-ai-corner-box')), /Motor IA cambiado a Automático \(Whisper Turbo\)/);
    assert.equal(iaBtn.getAttribute('data-active'), '1');

    clearFallbackCaptions(doc, win);
});

test('SPA navigation ignores hidden/preview players and stale ytInitialPlayerResponse metadata', () => {
    const inlinePreview = {
        id: 'inline-preview-player',
        isConnected: true,
        hidden: false,
        getAttribute: () => null,
        closest: sel => (sel.includes('#inline-preview-player') ? inlinePreview : null),
        getVideoData: () => ({ video_id: 'prevHome001' })
    };
    const hiddenOldWatch = {
        id: 'movie_player',
        isConnected: true,
        hidden: false,
        getAttribute: () => null,
        closest: sel => (sel.includes('ytd-watch-flexy[hidden]') ? {} : null),
        getVideoData: () => ({ video_id: 'oldVideo00A' })
    };
    const visibleNewWatch = {
        id: 'movie_player',
        isConnected: true,
        hidden: false,
        getAttribute: () => null,
        closest: () => null,
        getVideoData: () => ({ video_id: 'newVideo00B' })
    };

    const doc = {
        querySelector: sel => {
            if (sel === 'ytd-watch-flexy:not([hidden]) #movie_player') return visibleNewWatch;
            if (sel === '.html5-video-player') return inlinePreview;
            return null;
        },
        getElementById: id => {
            if (id === 'movie_player') return hiddenOldWatch;
            return null;
        }
    };
    assert.equal(selectActivePlayer(doc, '/watch?v=newVideo00B', 'newVideo00B'), visibleNewWatch);

    const docPreviewOnlyFallback = {
        querySelector: sel => (sel === '.html5-video-player' ? inlinePreview : null),
        getElementById: id => (id === 'movie_player' ? hiddenOldWatch : null)
    };
    assert.equal(selectActivePlayer(docPreviewOnlyFallback, '/watch?v=newVideo00B', 'newVideo00B'), hiddenOldWatch);

    // resolveVideoDurationSec must ignore stale ytInitialPlayerResponse from Video A when expectedVideoId is Video B
    const winStale = {
        ytInitialPlayerResponse: { videoDetails: { videoId: 'oldVideo00A', lengthSeconds: '1200' } }
    };
    const playerStale = {
        getDuration: () => 0,
        getPlayerResponse: () => ({ videoDetails: { videoId: 'oldVideo00A', lengthSeconds: '900' } })
    };
    assert.equal(resolveVideoDurationSec(playerStale, { duration: 0 }, winStale, 'newVideo00B'), 0);
    assert.equal(resolveVideoDurationSec(playerStale, { duration: 0 }, winStale, 'oldVideo00A'), 900);
});

test('startAiPretranscribeFallback retries segment_rejected with forceInit and falls back on 3rd rejection or decode failures', async () => {
    const vid = 'spaRetry001';
    const cmds = [];
    const elements = new Map();
    const listeners = new Map();
    const makeNode = tag => ({
        tagName: String(tag || 'div').toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        style: {},
        attrs: {},
        children: [],
        appendChild(c) { c.parentElement = this; this.children.push(c); if (c.id) elements.set(c.id, c); return c; },
        remove() { if (this.id) elements.delete(this.id); },
        setAttribute(k, v) { this.attrs[k] = String(v); },
        getAttribute(k) { return this.attrs[k] ?? null; },
        removeAttribute(k) { delete this.attrs[k]; },
        addEventListener() {},
        removeEventListener() {}
    });
    const videoEl = makeNode('video');
    videoEl.paused = false;
    videoEl.currentTime = 5;
    videoEl.duration = 120;
    const player = makeNode('div');
    player.id = 'movie_player';
    player.getVideoData = () => ({ video_id: vid });
    player.querySelector = sel => (sel === 'video' || sel === 'video.html5-main-video' ? videoEl : elements.get(sel.replace(/^#/, '')) || null);
    player.querySelectorAll = () => [];
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1' }, setAttribute() {}, removeAttribute() {} },
        head: makeNode('head'),
        createElement: makeNode,
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === 'video' ? videoEl : null),
        querySelectorAll: () => []
    };
    const fakeTap = {
        installed: true,
        getSegments: v => (v === vid ? [{
            seq: 1,
            videoId: vid,
            startSec: 0,
            endSec: 12,
            initSeg: new Uint8Array([0, 0, 0, 12]),
            bytes: new Uint8Array(64),
            mimeType: 'audio/mp4'
        }] : [])
    };
    class FakeCustomEvent {
        constructor(type, init) { this.type = type; this.detail = init?.detail; }
    }
    const win = {
        location: { href: `https://www.youtube.com/watch?v=${vid}`, pathname: '/watch' },
        __supratubeAudioTap: fakeTap,
        CustomEvent: FakeCustomEvent,
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) {
            if (ev?.type === 'supratube-whisper-cmd') cmds.push(ev.detail);
            for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev);
        },
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval
    };

    const ok = startManualAiCaptions({
        player,
        videoId: vid,
        userLang: 'es',
        asrEngine: 'turbo',
        doc,
        win,
        requestFn: async () => ({ status: 500, text: '' })
    });
    assert.equal(ok, true);
    assert.equal(win.__supratubeManualAiActive, true);
    assert.equal(cmds.filter(c => c.action === 'start').length, 1);

    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', { detail: { kind: 'ack', videoId: vid } }));
    for (let i = 0; i < 2; i++) {
        win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
            detail: { kind: 'segment_rejected', videoId: vid, workerIndex: 0, error: 'inactive' }
        }));
    }
    const retryStarts = cmds.filter(c => c.action === 'start' && c.pretranscribeOnly && c.forceInit);
    assert.equal(retryStarts.length, 2);

    // 3rd rejection falls back to live streaming start (forceInit: true, without pretranscribeOnly)
    win.dispatchEvent(new FakeCustomEvent('supratube-whisper-evt', {
        detail: { kind: 'segment_rejected', videoId: vid, workerIndex: 0, error: 'inactive' }
    }));
    const liveFallbackStart = cmds.find(c => c.action === 'start' && !c.pretranscribeOnly && c.forceInit === true);
    assert.ok(liveFallbackStart, '3rd segment_rejected must fall back to live streaming with forceInit: true');

    clearFallbackCaptions(doc, win);
    assert.equal(win.__supratubeManualAiActive, false);
});

test('page-hook MSE tap captures initSeg under platformLite and never leaks segments across SPA video IDs', () => {
    const code = fs.readFileSync(path.resolve('page-hook.js'), 'utf8');
    const sbListeners = new Map();
    const dispatched = [];
    const makeBuffered = ranges => ({
        length: ranges.length,
        start: i => ranges[i][0],
        end: i => ranges[i][1]
    });
    let activeRanges = [];
    class FakeSourceBuffer {
        get buffered() { return makeBuffered(activeRanges); }
        addEventListener(ev, fn) {
            if (!sbListeners.has(this)) sbListeners.set(this, new Map());
            sbListeners.get(this).set(ev, fn);
        }
        abort() {}
        appendBuffer() {}
    }
    class FakeMediaSource {
        addSourceBuffer() { return new FakeSourceBuffer(); }
    }
    const win = {
        top: null,
        self: null,
        location: { href: 'https://www.youtube.com/watch?v=spaVidA0001', pathname: '/watch' },
        localStorage: { getItem: k => (k === 'supratube_platform_lite_enabled' ? '1' : null), setItem() {} },
        document: { documentElement: { dataset: {} }, addEventListener() {} },
        MediaSource: FakeMediaSource,
        SourceBuffer: FakeSourceBuffer,
        CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
        dispatchEvent: ev => dispatched.push(ev),
        addEventListener() {},
        removeEventListener() {},
        setTimeout,
        clearTimeout
    };
    win.top = win;
    win.self = win;
    const ctx = vm.createContext({
        window: win,
        document: win.document,
        localStorage: win.localStorage,
        MediaSource: FakeMediaSource,
        SourceBuffer: FakeSourceBuffer,
        CustomEvent: win.CustomEvent,
        URL,
        JSON,
        Proxy,
        Reflect,
        WeakMap,
        WeakSet,
        Map,
        Set,
        Array,
        Uint8Array,
        ArrayBuffer,
        Function,
        Object,
        String,
        Number,
        Boolean,
        Date,
        Math,
        setTimeout,
        clearTimeout
    });
    vm.runInContext(code, ctx, { filename: 'page-hook.js' });

    const ms = new FakeMediaSource();
    const sb = ms.addSourceBuffer('audio/mp4; codecs="mp4a.40.2"');
    const mkBox = (tag, payload) => {
        const out = new Uint8Array(8 + payload.length);
        const dv = new DataView(out.buffer);
        dv.setUint32(0, out.length, false);
        for (let i = 0; i < 4; i++) out[4 + i] = tag.charCodeAt(i);
        out.set(payload, 8);
        return out;
    };
    const ftyp = mkBox('ftyp', new Uint8Array(8));
    const mdhdBody = new Uint8Array(24);
    new DataView(mdhdBody.buffer).setUint32(12, 48000, false);
    const moov = mkBox('moov', mkBox('mdia', mkBox('mdhd', mdhdBody)));
    const initBuf = new Uint8Array(ftyp.length + moov.length);
    initBuf.set(ftyp, 0);
    initBuf.set(moov, ftyp.length);

    // platformLite ON + manual AI OFF: captures initSeg only, emits no segment events
    win.__supratubeManualAiActive = false;
    sb.appendBuffer(initBuf);
    assert.equal(dispatched.filter(e => e.type === 'supratube-audio-segment').length, 0);

    // Now user clicks [IA] mid-video: media chunk should emit immediately using the captured initSeg
    win.__supratubeManualAiActive = true;
    const moofChunk = mkBox('moof', new Uint8Array(20));
    sb.appendBuffer(moofChunk);
    activeRanges = [[0, 10]];
    sbListeners.get(sb)?.get('updateend')?.();
    assert.equal(dispatched.filter(e => e.type === 'supratube-audio-segment').length, 1);

    const segsA = win.__supratubeAudioTap.getSegments('spaVidA0001', { buffered: makeBuffered([[0, 10]]) });
    assert.equal(segsA.length, 1);
    assert.equal(segsA[0].initSeg.byteLength, initBuf.byteLength);

    // SPA navigation to Video B: must NOT leak Video A's segments
    const segsB = win.__supratubeAudioTap.getSegments('spaVidB0002', { buffered: makeBuffered([[0, 10]]) });
    assert.equal(segsB.length, 0);
});

test('Shorts AI roll-up stays <= 2 compact lines across 3s+ segments and loops inside a fixed centered canvas with tight text-only background', () => {
    const elements = new Map();
    const listeners = new Map();
    const vidListeners = new Map();
    const createNode = tag => ({
        nodeType: 1,
        tagName: String(tag || 'div').toUpperCase(),
        id: '',
        className: '',
        textContent: '',
        attrs: {},
        style: {},
        children: [],
        get firstChild() { return this.children[0] || null; },
        setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
        removeAttribute(k) { delete this.attrs[k]; },
        appendChild(c) {
            if (c && typeof c === 'object') {
                c.parentElement = this;
                if (!c.isText) this.children.push(c);
                if (c.id) elements.set(c.id, c);
            }
            return c;
        },
        removeChild(c) {
            const idx = this.children.indexOf(c);
            if (idx >= 0) this.children.splice(idx, 1);
            return c;
        },
        remove() { if (this.id) elements.delete(this.id); },
        addEventListener(ev, fn) { if (!vidListeners.has(ev)) vidListeners.set(ev, new Set()); vidListeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { vidListeners.get(ev)?.delete(fn); },
        querySelector() { return null; },
        querySelectorAll() { return []; }
    });
    const videoEl = createNode('video');
    videoEl.currentTime = 0;
    videoEl.paused = false;
    const player = createNode('div');
    player.id = 'shorts-player';
    player.clientWidth = 360;
    player.clientHeight = 640;
    player.getVideoData = () => ({ video_id: 'shortRoll01' });
    player.querySelector = sel => {
        if (sel === 'video') return videoEl;
        if (sel === '#supratube-fallback-captions') return elements.get('supratube-fallback-captions') || null;
        if (sel === '#supratube-ai-corner-box') return elements.get('supratube-ai-corner-box') || null;
        return null;
    };
    const doc = {
        documentElement: { dataset: { supratubeWhisperBridge: '1' }, setAttribute() {}, removeAttribute() {} },
        head: createNode('head'),
        createElement: tag => createNode(tag),
        createTextNode: txt => ({ isText: true, textContent: txt }),
        getElementById: id => elements.get(id) || null,
        querySelector: sel => (sel === 'video' ? videoEl : null),
        querySelectorAll: () => []
    };
    const win = {
        location: { href: 'https://www.youtube.com/shorts/shortRoll01', pathname: '/shorts/shortRoll01' },
        __supratubeAudioTap: { installed: true, getSegments: () => [] },
        CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i?.detail; } },
        addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
        removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
        dispatchEvent(ev) { for (const fn of [...(listeners.get(ev?.type) || [])]) fn(ev); },
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval
    };

    const ok = startManualAiCaptions({
        player,
        videoId: 'shortRoll01',
        userLang: 'es',
        doc,
        win,
        requestFn: async () => ({ status: 200, text: '' })
    });
    assert.equal(ok, true);

    win.dispatchEvent(new win.CustomEvent('supratube-whisper-evt', {
        detail: {
            kind: 'srt_segment',
            videoId: 'shortRoll01',
            segId: 'seg0',
            startSec: 0,
            endSec: 10,
            validStartSec: 0,
            validEndSec: 10,
            cues: [
                { start: 0, end: 5, text: 'importante. Esa información se conoció antes de este último derrame en la cordillera.' },
                { start: 5, end: 10, text: 'que se encuentra a más de 3,000 m de altura y de manera incompleta uno de los episodios' }
            ]
        }
    }));

    const box = elements.get('supratube-fallback-captions');
    const segEl = box?.children?.[0];
    assert.ok(box && segEl);

    const checkAt = timeSec => {
        videoEl.currentTime = timeSec;
        for (const fn of (vidListeners.get('timeupdate') || [])) fn();
        assert.equal(box.style.left, '4%');
        assert.equal(box.style.width, '92%');
        assert.equal(box.style.textAlign, 'center');
        assert.equal(box.style.pointerEvents, 'none');
        assert.ok(segEl.children.length >= 1 && segEl.children.length <= 2, `t=${timeSec} expected <= 2 rows, got ${segEl.children.length}`);
        for (const row of segEl.children) {
            assert.equal(row.className, 'supratube-caption-row');
            assert.equal(row.style.display, 'block');
            assert.equal(row.style.background, 'transparent');
            const line = row.children[0];
            assert.equal(line.className, 'supratube-caption-line');
            assert.equal(line.style.display, 'inline');
            assert.equal(line.style.boxDecorationBreak, 'clone');
            assert.equal(line.style.WebkitBoxDecorationBreak, 'clone');
            assert.ok(String(line.textContent || '').length <= 25, `t=${timeSec} line too long (${line.textContent.length}): ${line.textContent}`);
        }
    };

    checkAt(1);
    checkAt(4.2);
    checkAt(7.5);
    checkAt(0.5);

    clearFallbackCaptions(doc, win);
});

test('Shorts live traditional segmenter caps cues at <= 2 lines and <= 24 chars per line', () => {
    const seg = createLiveTraditionalSegmenter({ maxCueChars: 46, maxLineChars: 24 });
    const sample = 'importante. Esa información se conoció antes de este último derrame que se encuentra a más de 3,000 m de altura en plena cordillera.';
    const out = seg.push(sample, { mode: 'final', isShorts: true, nowMs: 4000 });
    const lines = out.split('\n').filter(Boolean);
    assert.ok(lines.length >= 1 && lines.length <= 2, `expected <= 2 lines, got ${lines.length}`);
    assert.ok(lines.every(l => l.length <= 24), `expected all lines <= 24 chars, got: ${JSON.stringify(lines)}`);
});
