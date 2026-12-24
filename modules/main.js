import { CFG } from './config.js';
import { getVideoId, isShortsUrl, selectActivePlayer, readBridgeSettings, subscribeSettings, gmRequest } from './utils.js';
import { isAdPlaying } from './adblock.js';
import { fetchSponsorSegments, renderGreenProgressBar, tickSponsorBlock } from './sponsorblock.js';
import { apply1080pQuality } from './quality.js';
import { resolveUserNativeLang, parseGeoCookie } from './geo-lang.js';
import {
    bindManualCaptionListeners,
    applySmartSubtitles,
    installTimedtextMonitor,
    clearFallbackCaptions,
    isFallbackCaptionsActive,
    isManualAiCaptionsActive,
    detectVideoAudioLang,
    ensureAiSubtitleButton,
    removeAiSubtitleButtons,
    startManualAiCaptions,
    stopBackgroundAiPretranscribe,
    restartActiveAiCaptionsIfRunning,
    resolveAsrEngineChoice,
    formatAsrEngineLabel
} from './subtitles.js';
import { createAiSummaryController } from './ai-summary.js';
import { createTranscriptDownloadController } from './transcript-download.js';

installTimedtextMonitor(window);

const resolveTdFactory = () =>
    typeof createTranscriptDownloadController === 'function'
        ? createTranscriptDownloadController
        : (typeof __supratubeTdExports !== 'undefined' ? __supratubeTdExports?.createTranscriptDownloadController : null);

const isMasterOn = (settings = S.settings) => settings?.enabled !== false;

const S = {
    settings: readBridgeSettings(document),
    videoId: null,
    lastUrl: typeof location !== 'undefined' ? location.href : '',
    sbState: { lastSkippedUuid: null, mutedSegUuid: null, prevVolume: 1 },
    sbSegments: [],
    sbVideoId: null,
    sbCache: new Map(),
    qualityState: { manualOverride: false, lastFormatId: null },
    userNativeLang: null,
    subsAppliedForVideo: null,
    subsUserTouchedVideo: null,
    _subInFlight: null,
    _lastAudioLang: null,
    _aiCtrl: createAiSummaryController({ doc: document, win: window }),
    _tdCtrl: (() => {
        const tdFactory = resolveTdFactory();
        return typeof tdFactory === 'function'
            ? tdFactory({
                doc: document,
                win: window,
                getUserLang: () => getEffectiveUserLang(),
                getAsrEngine: () => S.settings?.asrEngine || 'auto',
                getAiAudioLang: () => S.settings?.aiAudioLang || 'auto',
                getAiTranslate: () => S.settings?.aiTranslate !== false,
                getAiTranslateLang: () => S.settings?.aiTranslateLang || 'auto',
                onToggleAiSubtitles: ({ videoId }) => toggleAiSubtitlesForVideo(videoId),
                requestFn: gmRequest
            })
            : { setEnabled() {}, setOptions() {}, scan() {}, destroy() {} };
    })(),
    _player: null,
    _video: null,
    _videoListened: false,
    _navObs: null,
    _mainInterval: null,
    _subTimers: [],
    _unsubSettings: null,
    _abortCtrl: typeof AbortController === 'function' ? new AbortController() : null,
    _tornDown: false,
    _suspended: false,
    _sbRafId: null,
    _navTimer: null,
    _lastSbTick: 0
};

function getPlayer() {
    const selected = selectActivePlayer(document, location.pathname, getVideoId() || S.videoId);
    if (selected) {
        if (S._player !== selected) {
            S._player = selected;
            S._video = null;
            S._videoListened = false;
        }
        return S._player;
    }
    if (S._player && S._player.isConnected) {
        const h = S._player.getAttribute?.('hidden');
        const isHidden = Boolean(S._player.hidden || (h !== null && h !== undefined) || S._player.closest?.('[hidden]'));
        const isPreviewOnWatch = !isShortsUrl(location.pathname) && S._player.id === 'inline-preview-player';
        if (!isHidden && !isPreviewOnWatch) return S._player;
        S._player = null;
        S._video = null;
        S._videoListened = false;
    }
    return null;
}

function getVideo() {
    if (S._video && S._video.isConnected) return S._video;
    const p = getPlayer();
    S._video = p ? p.querySelector('video') : document.querySelector('video');
    if (S._video && !S._videoListened) {
        bindVideoEvents(S._video);
        S._videoListened = true;
    }
    return S._video;
}

function clearVideoCache() {
    S._player = null;
    S._video = null;
    S._videoListened = false;
    S.qualityState.manualOverride = false;
    S.qualityState.lastFormatId = null;
    S.subsAppliedForVideo = null;
    S.subsUserTouchedVideo = null;
    S._subInFlight = null;
    S._lastAudioLang = null;
}

function refreshProgressBar() {
    const v = getVideo();
    renderGreenProgressBar(
        S.sbSegments,
        v?.duration || 0,
        document,
        Boolean(S.settings.sponsorBlock && S.settings.greenBar)
    );
}

function getEffectiveUserLang() {
    const geoLang = parseGeoCookie(typeof document !== 'undefined' ? document.cookie : '')?.lang || '';
    const navLang = typeof navigator !== 'undefined' ? String(navigator.language || '').split('-')[0].toLowerCase() : '';
    return S.userNativeLang || geoLang || navLang || 'es';
}

const isTabVisible = () => typeof document === 'undefined' || (!document.hidden && document.visibilityState !== 'hidden');

function toggleAiSubtitlesForVideo(vid) {
    const urlVid = getVideoId();
    const targetVid = vid || urlVid || S.videoId;
    if (targetVid && S.videoId !== targetVid) {
        clearTimeout(S._navTimer);
        S._navTimer = null;
        stopBackgroundAiPretranscribe(window);
        clearFallbackCaptions(document, window);
        clearVideoCache();
        S.videoId = targetVid;
        S.lastUrl = location.href;
    }
    const p = getPlayer();
    if (!targetVid || !p) return false;
    const lang = getEffectiveUserLang();
    try { window.__supratubeManualAiActive = true; } catch {}
    const started = startManualAiCaptions({
        player: p,
        videoId: targetVid,
        userLang: lang,
        asrEngine: S.settings?.asrEngine || 'auto',
        aiAudioLang: S.settings?.aiAudioLang || 'auto',
        aiTranslate: S.settings?.aiTranslate !== false,
        aiTranslateLang: S.settings?.aiTranslateLang || 'auto',
        doc: document,
        win: window,
        requestFn: gmRequest
    });
    if (started) {
        S.subsAppliedForVideo = targetVid;
        S.subsUserTouchedVideo = null;
    } else {
        S.subsUserTouchedVideo = targetVid;
    }
    try { window.__supratubeManualAiActive = Boolean(started); } catch {}
    if (!S.userNativeLang) {
        resolveUserNativeLang().then(l => { S.userNativeLang = l; }).catch(() => {});
    }
    syncIaButton();
    return started;
}

function syncIaButton() {
    if (!S.videoId || !S.settings.autoSubtitles) {
        ensureAiSubtitleButton({ doc: document, win: window, enabled: false });
        return;
    }
    ensureAiSubtitleButton({
        player: getPlayer(),
        doc: document,
        win: window,
        enabled: true,
        onToggle: () => toggleAiSubtitlesForVideo()
    });
}

async function runSubtitlesForCurrentVideo() {
    const vid = S.videoId;
    if (!vid || !S.settings.autoSubtitles) return;
    if (S.subsUserTouchedVideo === vid || S._subInFlight === vid || isFallbackCaptionsActive(window, vid)) return;
    const player = getPlayer();
    if (!player) return;
    S._subInFlight = vid;
    try {
        if (!S.userNativeLang) {
            S.userNativeLang = await resolveUserNativeLang();
        }
        if (getVideoId() !== vid || S.subsUserTouchedVideo === vid || isFallbackCaptionsActive(window, vid)) return;
        const activePlayer = getPlayer();
        if (!activePlayer || activePlayer.classList?.contains?.('ad-showing') || activePlayer.classList?.contains?.('ad-interrupting')) return;
        const activeAudioLang = detectVideoAudioLang({ activeAudioTrack: activePlayer.getAudioTrack?.() });
        if (activeAudioLang) {
            S._lastAudioLang = activeAudioLang;
        }
        const applied = await applySmartSubtitles(activePlayer, {
            enabled: S.settings.autoSubtitles,
            userLang: S.userNativeLang,
            expectedVideoId: vid,
            doc: document,
            win: window,
            gmRequestFn: gmRequest
        });
        const refreshedAudio = detectVideoAudioLang({ activeAudioTrack: activePlayer.getAudioTrack?.() });
        if (refreshedAudio) S._lastAudioLang = refreshedAudio;
        if (applied) {
            S.subsAppliedForVideo = vid;
        }
    } finally {
        if (S._subInFlight === vid) S._subInFlight = null;
    }
}

function bindVideoEvents(video) {
    const evtOpts = S._abortCtrl?.signal ? { passive: true, signal: S._abortCtrl.signal } : { passive: true };
    video.addEventListener('canplay', () => {
        if (S._suspended || !isMasterOn()) return;
        const p = getPlayer();
        if (!isAdPlaying(p)) {
            apply1080pQuality(p, S.qualityState, S.settings.auto1080p, { isShorts: isShortsUrl(location.pathname) });
        }
        refreshProgressBar();
        runSubtitlesForCurrentVideo();
    }, evtOpts);

    video.addEventListener('pause', () => {
        if (S._suspended || !isMasterOn()) return;
        try {
            if ((Number(video.currentTime) || 0) > 0.25 && video.dataset) {
                video.dataset.stUserPaused = '1';
            }
        } catch {}
    }, evtOpts);

    video.addEventListener('play', () => {
        if (S._suspended || !isMasterOn()) return;
        try {
            if (video.dataset?.stUserPaused) delete video.dataset.stUserPaused;
        } catch {}
        if (
            S.videoId &&
            S.settings.autoSubtitles &&
            S.subsUserTouchedVideo !== S.videoId &&
            !S._subInFlight &&
            !isFallbackCaptionsActive(window, S.videoId)
        ) {
            runSubtitlesForCurrentVideo();
        }
    }, evtOpts);

    video.addEventListener('durationchange', () => { if (!S._suspended && isMasterOn()) refreshProgressBar(); }, evtOpts);
    video.addEventListener('loadedmetadata', () => { if (!S._suspended && isMasterOn()) refreshProgressBar(); }, evtOpts);
}

function sbRafLoop(ts) {
    const canRun = Boolean(
        S.settings.sponsorBlock &&
        S.sbSegments.length > 0 &&
        (location.pathname.startsWith('/watch') || location.pathname.startsWith('/shorts'))
    );
    if (!canRun) {
        S._sbRafId = null;
        return;
    }
    if (ts - S._lastSbTick >= 300) {
        S._lastSbTick = ts;
        tickSponsorBlock({
            video: getVideo(),
            segments: S.sbSegments,
            state: S.sbState,
            enabled: S.settings.sponsorBlock
        });
    }
    S._sbRafId = requestAnimationFrame(sbRafLoop);
}

function ensureSBLoop() {
    if (
        !S._sbRafId &&
        S.settings.sponsorBlock &&
        S.sbSegments.length > 0 &&
        (location.pathname.startsWith('/watch') || location.pathname.startsWith('/shorts'))
    ) {
        S._sbRafId = requestAnimationFrame(sbRafLoop);
    }
}

async function loadSponsorForVideo(vid) {
    if (!vid || !S.settings.sponsorBlock) {
        S.sbSegments = [];
        refreshProgressBar();
        return;
    }
    if (vid === S.sbVideoId && S.sbSegments.length) {
        refreshProgressBar();
        return;
    }
    S.sbVideoId = vid;
    S.sbSegments = [];
    const segs = await fetchSponsorSegments(vid, S.sbCache);
    if (S.videoId === vid) {
        S.sbSegments = segs;
        refreshProgressBar();
        if (segs.length > 0) ensureSBLoop();
    }
}

function clearSubTimers() {
    for (const id of S._subTimers) clearTimeout(id);
    S._subTimers.length = 0;
}

function onNavigate() {
    if (S._suspended || !isMasterOn()) return;
    S.lastUrl = location.href;
    clearTimeout(S._navTimer);
    clearSubTimers();
    const immediateVid = getVideoId();
    if (immediateVid !== S.videoId) {
        stopBackgroundAiPretranscribe(window);
        clearFallbackCaptions(document, window);
        clearVideoCache();
        S.videoId = null;
    }
    const onShorts = isShortsUrl(location.pathname);
    S._navTimer = setTimeout(() => {
        if (S._tornDown) return;
        const vid = getVideoId();
        const sameVideo = Boolean(vid && vid === S.videoId);
        if (!sameVideo) {
            stopBackgroundAiPretranscribe(window);
            clearVideoCache();
            clearFallbackCaptions(document, window);
        }
        S.videoId = vid;

        if (vid) {
            loadSponsorForVideo(vid);
            ensureSBLoop();
            syncIaButton();
            (onShorts ? [1200] : [500, 1500, 3000]).forEach(delay => {
                const tid = setTimeout(() => {
                    if (S._tornDown || S.videoId !== vid) return;
                    const p = getPlayer();
                    if (!isAdPlaying(p)) {
                        apply1080pQuality(p, S.qualityState, S.settings.auto1080p, { isShorts: onShorts });
                    }
                    syncIaButton();
                    runSubtitlesForCurrentVideo();
                }, delay);
                S._subTimers.push(tid);
            });
        } else {
            S.sbSegments = [];
            removeAiSubtitleButtons(document);
            refreshProgressBar();
        }
        if (!onShorts) {
            S._aiCtrl.tick({ enabled: Boolean(S.settings.aiSummary), url: location.href, videoId: vid });
        }
    }, onShorts ? 120 : 350);
}

/** Cleanly disconnect all active timers, observers, and DOM listeners before hot-reinjection. */
function teardown() {
    if (S._tornDown) return;
    S._tornDown = true;
    clearTimeout(S._navTimer);
    S._navTimer = null;
    clearSubTimers();
    clearInterval(S._mainInterval);
    S._mainInterval = null;
    if (S._sbRafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(S._sbRafId);
    }
    S._sbRafId = null;
    try { S._navObs?.disconnect?.(); } catch {}
    S._navObs = null;
    try { S._unsubSettings?.(); } catch {}
    S._unsubSettings = null;
    try { S._abortCtrl?.abort?.(); } catch {}
    try { S._aiCtrl?.destroy?.(); } catch {}
    try { S._tdCtrl?.destroy?.(); } catch {}
    clearFallbackCaptions(document, window);
    stopBackgroundAiPretranscribe(window);
    removeAiSubtitleButtons(document);
    try { window.__supratubeManualAiActive = false; } catch {}
    try { window.__supratubeEjecutado = false; } catch {}
}

function boot() {
    if (document?.documentElement?.dataset && CFG?.version) {
        document.documentElement.dataset.supratubeVersion = CFG.version;
    }
    bindManualCaptionListeners(document, window, null, () => {
        const vid = S.videoId;
        const wasFallback = isFallbackCaptionsActive(window, vid);
        if (wasFallback) {
            S.subsUserTouchedVideo = vid;
            clearFallbackCaptions(document, window);
            return;
        }
        const p = getPlayer();
        const wasNativeOn = Boolean(p?.isSubtitlesOn?.());
        S.subsUserTouchedVideo = vid;
        setTimeout(() => {
            if (getVideoId() !== vid) return;
            if (isManualAiCaptionsActive(window, vid)) return;
            const curPlayer = getPlayer();
            if (!curPlayer) return;
            const nowOn = Boolean(curPlayer.isSubtitlesOn?.());
            if (!wasNativeOn && !nowOn && vid && S.settings.autoSubtitles) {
                Promise.resolve(S.userNativeLang || resolveUserNativeLang())
                    .then(lang => {
                        S.userNativeLang = lang;
                        if (getVideoId() !== vid) return;
                        return applySmartSubtitles(curPlayer, {
                            enabled: S.settings.autoSubtitles,
                            userLang: lang,
                            expectedVideoId: vid,
                            doc: document,
                            win: window,
                            gmRequestFn: gmRequest,
                            manualForce: true
                        });
                    })
                    .catch(() => {});
                return;
            }
            if (typeof curPlayer.isSubtitlesOn === 'function' && !nowOn) {
                clearFallbackCaptions(document, window);
            }
        }, 60);
    });
    resolveUserNativeLang().then(lang => { S.userNativeLang = lang; }).catch(() => {});
    function syncThreeDotsMenu() {
        const transcript = S.settings.transcriptDownload !== false;
        const thumbnail = S.settings.thumbnailDownload !== false;
        const aiSubtitles = S.settings.autoSubtitles !== false;
        if (typeof S._tdCtrl.setOptions === 'function') {
            S._tdCtrl.setOptions({ transcript, thumbnail, aiSubtitles });
        } else {
            S._tdCtrl.setEnabled(transcript || thumbnail || aiSubtitles);
        }
    }

    function startRuntimeLoops() {
        clearInterval(S._mainInterval);
        S._mainInterval = setInterval(() => {
            if (S._tornDown || S._suspended || !isMasterOn()) return;
            if (location.href !== S.lastUrl || getVideoId() !== S.videoId) {
                S.lastUrl = location.href;
                onNavigate();
            }
            const onShortsTick = isShortsUrl(location.pathname);
            if (onShortsTick) S._shortsSlowTick = (S._shortsSlowTick || 0) + 1;
            const runSlowTick = !onShortsTick || (S._shortsSlowTick % 3 === 0);
            if (S.settings.sponsorBlock && S.settings.greenBar && S.sbSegments.length && !document.getElementById('supratube-sb-track')) {
                refreshProgressBar();
            }
            if (S.videoId && S.settings.autoSubtitles && S.subsUserTouchedVideo !== S.videoId) {
                const p = getPlayer();
                if (p && !p.classList?.contains?.('ad-showing')) {
                    const liveAudioLang = detectVideoAudioLang({ activeAudioTrack: p.getAudioTrack?.() });
                    if (liveAudioLang && liveAudioLang !== S._lastAudioLang) {
                        const hadPrev = S._lastAudioLang !== null;
                        S._lastAudioLang = liveAudioLang;
                        if (hadPrev) {
                            S.subsAppliedForVideo = null;
                            runSubtitlesForCurrentVideo();
                        }
                    }
                }
            }
            if (!isShortsUrl(location.pathname)) {
                S._aiCtrl.tick({ enabled: Boolean(S.settings.aiSummary), url: location.href, videoId: S.videoId });
            }
            if (runSlowTick && (S.settings.transcriptDownload !== false || S.settings.thumbnailDownload !== false || S.settings.autoSubtitles !== false)) S._tdCtrl.scan();
            syncIaButton();
        }, 800);

        try { S._navObs?.disconnect?.(); } catch {}
        S._navObs = new MutationObserver(() => {
            if (S._suspended || !isMasterOn()) return;
            if (location.href !== S.lastUrl) {
                S.lastUrl = location.href;
                onNavigate();
            }
        });
        if (document.body) {
            S._navObs.observe(document.body, { childList: true, subtree: false });
        }
    }

    function suspendRuntime() {
        S._suspended = true;
        clearTimeout(S._navTimer);
        S._navTimer = null;
        clearSubTimers();
        clearInterval(S._mainInterval);
        S._mainInterval = null;
        if (S._sbRafId && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(S._sbRafId);
        }
        S._sbRafId = null;
        try { S._navObs?.disconnect?.(); } catch {}
        S._navObs = null;
        S.sbSegments = [];
        try { renderGreenProgressBar([], 0, document, false); } catch {}
        stopBackgroundAiPretranscribe(window);
        clearFallbackCaptions(document, window);
        removeAiSubtitleButtons(document);
        try { window.__supratubeManualAiActive = false; } catch {}
        try { S._aiCtrl.tick({ enabled: false, url: location.href, videoId: '' }); } catch {}
        try {
            if (typeof S._tdCtrl.setOptions === 'function') {
                S._tdCtrl.setOptions({ transcript: false, thumbnail: false, aiSubtitles: false });
            } else {
                S._tdCtrl.setEnabled(false);
            }
        } catch {}
    }

    function resumeRuntime() {
        if (!S._suspended || S._tornDown) return;
        S._suspended = false;
        syncThreeDotsMenu();
        startRuntimeLoops();
        onNavigate();
    }

    syncThreeDotsMenu();

    S._unsubSettings = subscribeSettings(window, document, nextSettings => {
        const prevEngine = S.settings?.asrEngine;
        const prevAudioLang = S.settings?.aiAudioLang;
        const prevTranslate = S.settings?.aiTranslate !== false;
        const prevTranslateLang = S.settings?.aiTranslateLang || 'auto';
        const prevEnabled = isMasterOn(S.settings);
        S.settings = nextSettings;
        const nextEnabled = isMasterOn(nextSettings);
        try {
            localStorage.setItem('supratube_enabled', nextEnabled ? '1' : '0');
            localStorage.removeItem('supratube_ad_skip_enabled');
            localStorage.removeItem('supratube_anti_adblock_enabled');
            localStorage.removeItem('supratube_yt_optimizer_enabled');
            localStorage.removeItem('supratube_shorts_boost_enabled');
            localStorage.removeItem('supratube_watch_boost_enabled');
            localStorage.removeItem('supratube_platform_lite_enabled');
        } catch {}
        if (!nextEnabled) {
            suspendRuntime();
            return;
        }
        if (!prevEnabled || S._suspended) {
            resumeRuntime();
            return;
        }
        syncThreeDotsMenu();
        const activeVid = getVideoId() || S.videoId;
        let restartedAi = false;
        if (!S.settings.autoSubtitles) {
            clearFallbackCaptions(document, window);
        } else if (activeVid) {
            const engineChanged = Boolean(prevEngine && nextSettings?.asrEngine && prevEngine !== nextSettings.asrEngine);
            const audioLangChanged = (prevAudioLang || 'auto') !== (nextSettings?.aiAudioLang || 'auto');
            const translateChanged =
                (prevTranslate !== (nextSettings?.aiTranslate !== false)) ||
                (prevTranslateLang !== (nextSettings?.aiTranslateLang || 'auto'));
            if (engineChanged || audioLangChanged || translateChanged) {
                let changeNotice = '';
                if (engineChanged) {
                    const eff = resolveAsrEngineChoice(nextSettings.asrEngine, getEffectiveUserLang());
                    const label = formatAsrEngineLabel(eff);
                    changeNotice = String(nextSettings.asrEngine).trim().toLowerCase() === 'auto'
                        ? `Motor IA cambiado a Automático (${label})`
                        : `Motor IA cambiado a ${label}`;
                } else {
                    changeNotice = 'Configuración de subtítulos IA actualizada.';
                }
                restartedAi = restartActiveAiCaptionsIfRunning({
                    player: getPlayer(),
                    videoId: activeVid,
                    userLang: getEffectiveUserLang(),
                    asrEngine: nextSettings.asrEngine,
                    aiAudioLang: nextSettings.aiAudioLang || 'auto',
                    aiTranslate: nextSettings?.aiTranslate !== false,
                    aiTranslateLang: nextSettings?.aiTranslateLang || 'auto',
                    changeNotice,
                    doc: document,
                    win: window,
                    requestFn: gmRequest
                });
            }
        }
        refreshProgressBar();
        if (S.videoId) {
            const p = getPlayer();
            if (!isAdPlaying(p)) {
                apply1080pQuality(p, S.qualityState, S.settings.auto1080p, { isShorts: isShortsUrl(location.pathname) });
            }
            if (S.settings.autoSubtitles && !restartedAi && !isFallbackCaptionsActive(window, activeVid)) {
                S.subsAppliedForVideo = null;
                runSubtitlesForCurrentVideo();
            }
            if (S.settings.sponsorBlock) {
                loadSponsorForVideo(S.videoId);
                ensureSBLoop();
            }
        }
        if (!isShortsUrl(location.pathname)) {
            S._aiCtrl.tick({ enabled: Boolean(S.settings.aiSummary), url: location.href, videoId: S.videoId });
        }
        syncIaButton();
    });

    const sig = S._abortCtrl?.signal;
    const capOpts = sig ? { capture: true, signal: sig } : true;
    const passiveOpts = sig ? { passive: true, signal: sig } : { passive: true };

    document.addEventListener('click', ev => {
        if (S._suspended || !isMasterOn()) return;
        if (!ev.isTrusted) return;
        const item = ev.target?.closest?.('.ytp-quality-menu .ytp-menuitem');
        if (item) S.qualityState.manualOverride = true;
    }, capOpts);

    window.addEventListener('yt-navigate-start', () => {
        if (S._suspended || !isMasterOn()) return;
        S.sbVideoId = null;
        S.sbSegments = [];
        S.videoId = null;
        clearTimeout(S._navTimer);
        S._navTimer = null;
        try { window.__supratubeManualAiActive = false; } catch {}
        stopBackgroundAiPretranscribe(window);
        clearFallbackCaptions(document, window);
        clearVideoCache();
        S._aiCtrl.resetForVideo('', false);
    }, passiveOpts);
    window.addEventListener('yt-navigate-finish', () => { if (!S._suspended && isMasterOn()) onNavigate(); }, passiveOpts);
    window.addEventListener('yt-page-data-updated', () => { if (!S._suspended && isMasterOn()) onNavigate(); }, passiveOpts);
    window.addEventListener('popstate', () => { if (!S._suspended && isMasterOn()) onNavigate(); }, passiveOpts);
    document.addEventListener('visibilitychange', () => {
        if (!S._tornDown && !S._suspended && isMasterOn() && !document.hidden) {
            syncIaButton();
            runSubtitlesForCurrentVideo();
        }
    }, passiveOpts);

    if (!isMasterOn()) {
        suspendRuntime();
        return;
    }

    startRuntimeLoops();
    onNavigate();
}

try { window.__supratubeTeardown = teardown; } catch {}
if (document.readyState === 'loading') {
    const domOpts = S._abortCtrl?.signal ? { once: true, signal: S._abortCtrl.signal } : { once: true };
    document.addEventListener('DOMContentLoaded', boot, domOpts);
} else {
    boot();
}
