// Puente DOM entre el mundo MAIN y background.js (HTTP CORS, ajustes del popup e inicio de pestaña).

(() => {
    'use strict';

    if (typeof window !== 'undefined' && window.top !== window.self) {
        return;
    }

    if (typeof window.__supratubeContentTeardown === 'function') {
        try {
            window.__supratubeContentTeardown();
        } catch {}
    }

    const isRuntimeAlive = () => {
        try {
            return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
        } catch {
            return false;
        }
    };

    const SETTINGS_KEY = 'supratube_settings';
    const DEFAULT_SETTINGS = {
        enabled: true,
        adSkip: true,
        sponsorBlock: true,
        dearrowThumbnails: true,
        dearrowShiftPeek: true,
        dearrowSimpleFallback: true,
        greenBar: true,
        auto1080p: true,
        autoSubtitles: true,
        asrEngine: 'auto',
        aiAudioLang: 'auto',
        aiTranslate: true,
        aiTranslateLang: 'auto',
        aiSummary: true,
        transcriptDownload: true,
        thumbnailDownload: true,
        ytOptimizer: true
    };

    const syncSettingsToPage = (raw, dispatchEvent) => {
        const merged = {
            ...DEFAULT_SETTINGS,
            ...(raw && typeof raw === 'object' ? raw : {})
        };
        const masterEnabled = raw && typeof raw === 'object' && 'enabled' in raw
            ? raw.enabled !== false
            : true;
        merged.enabled = masterEnabled;
        const adBlockEnabled = raw && typeof raw === 'object' && 'adSkip' in raw
            ? raw.adSkip !== false
            : raw?.antiAdblock !== false;
        merged.adSkip = adBlockEnabled;
        const ytOptEnabled = raw && typeof raw === 'object' && 'ytOptimizer' in raw
            ? raw.ytOptimizer !== false
            : !(raw && raw.platformLite === false && raw.shortsBoost === false && raw.watchBoost === false);
        merged.ytOptimizer = ytOptEnabled;
        merged.dearrowThumbnails = raw && typeof raw === 'object' && 'dearrowThumbnails' in raw
            ? raw.dearrowThumbnails !== false
            : true;
        merged.dearrowShiftPeek = raw && typeof raw === 'object' && 'dearrowShiftPeek' in raw
            ? raw.dearrowShiftPeek !== false
            : true;
        merged.dearrowSimpleFallback = raw && typeof raw === 'object' && 'dearrowSimpleFallback' in raw
            ? raw.dearrowSimpleFallback !== false
            : true;
        if (document.documentElement) {
            document.documentElement.dataset.supratubeBridge = '1';
            document.documentElement.dataset.supratubeWhisperBridge = '1';
            document.documentElement.dataset.supratubeSettings = JSON.stringify(merged);
            if (masterEnabled && merged.dearrowThumbnails) {
                document.documentElement.dataset.supratubeDearrow = '1';
            } else {
                delete document.documentElement.dataset.supratubeDearrow;
            }
        }
        try {
            localStorage.setItem('supratube_enabled', masterEnabled ? '1' : '0');
            localStorage.setItem('supratube_ad_skip_enabled', adBlockEnabled ? '1' : '0');
            localStorage.removeItem('supratube_anti_adblock_enabled');
            localStorage.setItem('supratube_yt_optimizer_enabled', ytOptEnabled ? '1' : '0');
            localStorage.setItem('supratube_dearrow_enabled', merged.dearrowThumbnails ? '1' : '0');
            localStorage.removeItem('supratube_shorts_boost_enabled');
            localStorage.removeItem('supratube_watch_boost_enabled');
            localStorage.removeItem('supratube_platform_lite_enabled');
        } catch {}
        if (!masterEnabled) {
            try { stopWhisperCapture(); } catch {}
        }
        if (dispatchEvent) {
            window.dispatchEvent(new CustomEvent('supratube-settings-updated', { detail: merged }));
        }
    };

    syncSettingsToPage(DEFAULT_SETTINGS, false);

    try {
        chrome.storage.local.get(SETTINGS_KEY, datos => {
            if (chrome.runtime.lastError) return;
            syncSettingsToPage(datos?.[SETTINGS_KEY], true);
        });
    } catch {
        // Usar valores por defecto si storage aún no está listo.
    }

    const onStorageChanged = (cambios, area) => {
        if (area === 'local' && cambios?.[SETTINGS_KEY]) {
            syncSettingsToPage(cambios[SETTINGS_KEY].newValue, true);
        }
    };
    const syncGeoNativeLangToStorage = () => {
        try {
            const cookie = String(document.cookie || '');
            const m = cookie.match(/(?:^|;\s*)supratube_geo_lang=([^;]+)/);
            if (!m) return;
            const parsed = JSON.parse(decodeURIComponent(m[1]));
            const lang = String(parsed?.lang || '').trim().toLowerCase().split('-')[0];
            if (lang) chrome.storage.local.set({ supratube_native_lang: lang });
        } catch {}
    };
    syncGeoNativeLangToStorage();
    setTimeout(syncGeoNativeLangToStorage, 2500);
    try {
        chrome.storage.onChanged.addListener(onStorageChanged);
    } catch {
        // Ignorar si la extensión acaba de recargarse.
    }

    const onBridgeHttp = e => {
        if (!isRuntimeAlive()) {
            teardown();
            return;
        }
        const detalle = e.detail;
        if (!detalle?.requestId || !detalle?.url) return;

        const eventoRespuesta = `supratube-bridge-res-${detalle.requestId}`;

        try {
            chrome.runtime.sendMessage(
                {
                    action: 'SUPRATUBE_HTTP_REQUEST',
                    requestId: detalle.requestId,
                    url: detalle.url,
                    method: detalle.method,
                    headers: detalle.headers,
                    body: detalle.body,
                    anonymous: detalle.anonymous,
                    responseType: detalle.responseType || 'text',
                    timeout: detalle.timeout
                },
                respuesta => {
                    const payload = chrome.runtime.lastError
                        ? { error: chrome.runtime.lastError.message }
                        : (respuesta || { error: 'Sin respuesta del background' });
                    window.dispatchEvent(new CustomEvent(eventoRespuesta, { detail: payload }));
                }
            );
        } catch (err) {
            window.dispatchEvent(
                new CustomEvent(eventoRespuesta, {
                    detail: { error: err?.message || 'Error al enviar petición' }
                })
            );
        }
    };
    window.addEventListener('supratube-bridge-http', onBridgeHttp);

    const onBridgeAbort = e => {
        if (!isRuntimeAlive()) {
            teardown();
            return;
        }
        const requestId = e.detail?.requestId;
        if (!requestId) return;
        try {
            chrome.runtime.sendMessage({ action: 'SUPRATUBE_ABORT', requestId });
        } catch {
            // La pestaña pudo cerrarse antes de abortar.
        }
    };
    window.addEventListener('supratube-bridge-abort', onBridgeAbort);

    const captureByVideo = new WeakMap();
    let whisperSession = { active: false, videoId: '', pendingVideoId: '', sig: '', video: null, connected: false };
    let whisperStartSeq = 0;

    function disconnectProc(entry) {
        if (!entry) return;
        try {
            entry.proc.onaudioprocess = null;
            if (entry.connected) {
                entry.src.disconnect(entry.proc);
                entry.proc.disconnect(entry.mute);
                entry.connected = false;
            }
        } catch {}
    }

    function stopWhisperCapture(videoId = '') {
        whisperStartSeq++;
        const curVid = whisperSession.videoId || whisperSession.pendingVideoId;
        if (!whisperSession.active && !whisperSession.pendingVideoId) return;
        if (videoId && curVid && videoId !== curVid) return;
        const vid = curVid;
        const vidEl = whisperSession.video;
        whisperSession = { active: false, videoId: '', pendingVideoId: '', sig: '', video: null, connected: false };
        if (vidEl) {
            disconnectProc(captureByVideo.get(vidEl));
        }
        try {
            chrome.runtime.sendMessage({ action: 'SUPRATUBE_WHISPER_STOP', videoId: vid }).catch(() => {});
        } catch {}
    }

    function readStreamAudioTracks(vidEl) {
        try {
            const stream = vidEl.captureStream ? vidEl.captureStream() : vidEl.mozCaptureStream?.();
            const tracks = (stream?.getAudioTracks?.() || []).filter(t => t?.readyState !== 'ended');
            if (tracks.length) return tracks;
        } catch {}
        try {
            if (typeof MediaStream === 'function' && vidEl.srcObject instanceof MediaStream) {
                const tracks = (vidEl.srcObject.getAudioTracks?.() || []).filter(t => t?.readyState !== 'ended');
                if (tracks.length) return tracks;
            }
        } catch {}
        return [];
    }

    function refreshEntryAudioSource(vidEl, entry, force = false) {
        if (!vidEl || !entry || entry.usedMediaElement) return false;
        const freshTracks = readStreamAudioTracks(vidEl);
        if (!freshTracks.length) return false;
        const prevIds = (entry.tracks || []).map(t => t?.id || '').join(',');
        const nextIds = freshTracks.map(t => t?.id || '').join(',');
        if (!force && prevIds && prevIds === nextIds && freshTracks.every(t => t?.readyState !== 'ended')) {
            return false;
        }
        try {
            if (entry.connected) {
                try { entry.src.disconnect(entry.proc); } catch {}
            }
            entry.src = entry.ctx.createMediaStreamSource(new MediaStream(freshTracks));
            entry.tracks = freshTracks;
            if (entry.connected) {
                entry.src.connect(entry.proc);
            }
            return true;
        } catch {
            return false;
        }
    }

    function waitForPlaybackBeforeCapture(vidEl, token) {
        if (!vidEl || (!vidEl.paused && !vidEl.ended)) return Promise.resolve(true);
        return new Promise(resolve => {
            let settled = false;
            const cleanup = ok => {
                if (settled) return;
                settled = true;
                clearInterval(poll);
                vidEl.removeEventListener('play', onReady);
                vidEl.removeEventListener('playing', onReady);
                resolve(ok);
            };
            const onReady = () => {
                if (token !== whisperStartSeq) return cleanup(false);
                if (!vidEl.paused && !vidEl.ended) cleanup(true);
            };
            vidEl.addEventListener('play', onReady, { passive: true });
            vidEl.addEventListener('playing', onReady, { passive: true });
            const poll = setInterval(() => {
                if (token !== whisperStartSeq || !vidEl.isConnected) return cleanup(false);
                if (!vidEl.paused && !vidEl.ended) cleanup(true);
            }, 400);
        });
    }

    async function waitAudioTracks(vidEl, token, videoId) {
        const immediate = readStreamAudioTracks(vidEl);
        if (immediate.length) return immediate;

        if (vidEl.paused && !vidEl.ended) {
            window.dispatchEvent(new CustomEvent('supratube-whisper-evt', {
                detail: { kind: 'waiting_play', videoId }
            }));
            const ready = await waitForPlaybackBeforeCapture(vidEl, token);
            if (!ready || token !== whisperStartSeq) return [];
        }

        for (let attempt = 0; attempt < 8; attempt++) {
            if (token !== whisperStartSeq) return [];
            const tracks = readStreamAudioTracks(vidEl);
            if (tracks.length) return tracks;
            await new Promise(r => setTimeout(r, 350));
        }
        return [];
    }

    function resampleTo16k(input, srcRate) {
        if (!srcRate || srcRate === 16000) return new Float32Array(input);
        const ratio = srcRate / 16000;
        const outLen = Math.max(1, Math.floor(input.length / ratio));
        const out = new Float32Array(outLen);
        for (let i = 0; i < outLen; i++) {
            const idx = i * ratio;
            const i0 = Math.floor(idx);
            const i1 = Math.min(i0 + 1, input.length - 1);
            const frac = idx - i0;
            out[i] = input[i0] * (1 - frac) + input[i1] * frac;
        }
        return out;
    }

    function resolveTargetVideo(videoId) {
        const isVisibleVideo = el => {
            if (!el || el.isConnected === false) return false;
            const h = el.getAttribute?.('hidden');
            if (el.hidden || (h !== null && h !== undefined)) return false;
            if (el.closest?.('[hidden], ytd-browse[hidden], ytd-watch-flexy[hidden], #inline-preview-player, ytd-video-preview')) {
                return false;
            }
            return true;
        };
        const ordered = [
            videoId ? document.querySelector(`video[data-supratube-whisper-target="${videoId}"]`) : null,
            document.querySelector('ytd-watch-flexy:not([hidden]) #movie_player video.html5-main-video'),
            document.querySelector('#movie_player video.html5-main-video'),
            document.querySelector('ytd-reel-video-renderer[is-active] video'),
            document.querySelector('#shorts-player video')
        ];
        for (let i = 0; i < ordered.length; i++) {
            if (ordered[i] && isVisibleVideo(ordered[i])) return ordered[i];
        }
        const mains = document.querySelectorAll('video.html5-main-video');
        for (let i = 0; i < mains.length; i++) {
            if (isVisibleVideo(mains[i])) return mains[i];
        }
        const all = document.querySelectorAll('video');
        for (let i = 0; i < all.length; i++) {
            if (isVisibleVideo(all[i])) return all[i];
        }
        return ordered.find(Boolean) || all[0] || null;
    }

    async function startWhisperCapture({ videoId, targetLang = 'es', spokenLang = '', asrEngine = 'turbo', aiAudioLang = 'auto', manualForce = false, silentBackground = false, pretranscribeOnly = false, forceInit = false, workerCount = 2 }) {
        if (!videoId) return;
        const vidEl = resolveTargetVideo(videoId);
        if (!vidEl && !pretranscribeOnly) return;

        const effWorkers = Math.max(1, Math.min(2, Number(workerCount) || 2));
        const sig = `${videoId}:${targetLang}:${String(spokenLang || '')}:${String(asrEngine || 'turbo')}:${String(aiAudioLang || 'auto')}:${Boolean(manualForce)}:${Boolean(silentBackground)}:${Boolean(pretranscribeOnly)}:${effWorkers}`;
        if (!forceInit && whisperSession.sig === sig && (pretranscribeOnly || whisperSession.video === vidEl)) {
            if (whisperSession.active && whisperSession.videoId === videoId) {
                window.dispatchEvent(new CustomEvent('supratube-whisper-evt', {
                    detail: { kind: 'ack', videoId }
                }));
                return;
            }
            if (whisperSession.pendingVideoId === videoId) {
                return;
            }
        }

        const prevVid = whisperSession.videoId || whisperSession.pendingVideoId;
        if ((whisperSession.active || whisperSession.pendingVideoId) && prevVid !== videoId) {
            stopWhisperCapture(prevVid);
        }
        const token = ++whisperStartSeq;
        whisperSession.pendingVideoId = videoId;
        whisperSession.video = vidEl || null;
        whisperSession.sig = sig;

        const startRes = await new Promise(resolve => {
            try {
                chrome.runtime.sendMessage(
                    {
                        action: 'SUPRATUBE_WHISPER_START',
                        videoId,
                        targetLang,
                        spokenLang: String(spokenLang || ''),
                        asrEngine: String(asrEngine || 'turbo'),
                        aiAudioLang: String(aiAudioLang || 'auto'),
                        manualForce: Boolean(manualForce),
                        silentBackground: Boolean(silentBackground),
                        forceInit: Boolean(forceInit),
                        workerCount: effWorkers
                    },
                    r => resolve(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message || 'offscreen unavailable' } : (r || { ok: false }))
                );
            } catch (err) {
                resolve({ ok: false, error: err?.message || 'offscreen unavailable' });
            }
        });
        if (token !== whisperStartSeq) return;
        if (!startRes?.ok) {
            whisperSession.pendingVideoId = '';
            whisperSession.sig = '';
            window.dispatchEvent(new CustomEvent('supratube-whisper-evt', {
                detail: { kind: 'error', videoId, error: startRes?.error || 'offscreen unavailable' }
            }));
            return;
        }
        window.dispatchEvent(new CustomEvent('supratube-whisper-evt', {
            detail: { kind: 'ack', videoId }
        }));

        if (pretranscribeOnly) {
            if (vidEl) disconnectProc(captureByVideo.get(vidEl));
            whisperSession = { active: true, videoId, pendingVideoId: '', sig, video: vidEl || null, connected: false };
            return;
        }

        let entry = captureByVideo.get(vidEl);
        if (entry && (entry.ctx?.state === 'closed' || (!entry.usedMediaElement && entry.tracks?.some(t => t?.readyState === 'ended')))) {
            disconnectProc(entry);
            try { if (!entry.usedMediaElement) entry.ctx?.close?.(); } catch {}
            captureByVideo.delete(vidEl);
            entry = null;
        }
        if (entry && !entry.usedMediaElement) {
            const refreshed = refreshEntryAudioSource(vidEl, entry, true);
            if (!refreshed) {
                const fresh = await waitAudioTracks(vidEl, token, videoId);
                if (token !== whisperStartSeq) return;
                if (fresh.length) {
                    try {
                        if (entry.connected) {
                            try { entry.src.disconnect(entry.proc); } catch {}
                        }
                        entry.src = entry.ctx.createMediaStreamSource(new MediaStream(fresh));
                        entry.tracks = fresh;
                        if (entry.connected) entry.src.connect(entry.proc);
                    } catch {
                        entry = null;
                    }
                } else if (typeof entry.ctx?.createMediaElementSource === 'function') {
                    try {
                        if (entry.connected) {
                            try { entry.src.disconnect(entry.proc); } catch {}
                        }
                        const elSrc = vidEl.__supratubeMediaElemSrc || entry.ctx.createMediaElementSource(vidEl);
                        vidEl.__supratubeMediaElemSrc = elSrc;
                        elSrc.connect(entry.ctx.destination);
                        entry.src = elSrc;
                        entry.usedMediaElement = true;
                        entry.tracks = [];
                        if (entry.connected) entry.src.connect(entry.proc);
                    } catch {
                        disconnectProc(entry);
                        captureByVideo.delete(vidEl);
                        entry = null;
                    }
                } else {
                    disconnectProc(entry);
                    captureByVideo.delete(vidEl);
                    entry = null;
                }
            }
        }
        if (!entry) {
            const aTracks = await waitAudioTracks(vidEl, token, videoId);
            if (token !== whisperStartSeq) return;

            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            let ctx = vidEl.__supratubeAudioCtx || null;
            if (ctx?.state === 'closed') ctx = null;
            if (!ctx) {
                try {
                    ctx = new Ctx({ sampleRate: 16000 });
                } catch {
                    ctx = new Ctx();
                }
                vidEl.__supratubeAudioCtx = ctx;
            }

            let src = null;
            let usedMediaElement = false;
            if (aTracks.length) {
                src = ctx.createMediaStreamSource(new MediaStream(aTracks));
            } else if (typeof ctx.createMediaElementSource === 'function') {
                try {
                    src = vidEl.__supratubeMediaElemSrc || ctx.createMediaElementSource(vidEl);
                    vidEl.__supratubeMediaElemSrc = src;
                    src.connect(ctx.destination);
                    usedMediaElement = true;
                } catch {
                    src = null;
                }
            }
            if (!src) {
                whisperSession.pendingVideoId = '';
                window.dispatchEvent(new CustomEvent('supratube-whisper-evt', {
                    detail: { kind: 'error', videoId, error: 'no audio track' }
                }));
                return;
            }
            const proc = ctx.createScriptProcessor(2048, 1, 1);
            const mute = ctx.createGain();
            mute.gain.value = 0;
            mute.connect(ctx.destination);
            entry = { ctx, tracks: aTracks, src, proc, mute, connected: false, boundSeek: false, boundPlay: false, usedMediaElement, zeroBatches: 0 };
            captureByVideo.set(vidEl, entry);
        }

        if (!entry.boundSeek) {
            entry.boundSeek = true;
            vidEl.addEventListener('seeked', () => {
                if (whisperSession.active && whisperSession.video === vidEl) {
                    chrome.runtime.sendMessage({ action: 'SUPRATUBE_WHISPER_RESET', videoId: whisperSession.videoId }).catch(() => {});
                }
            }, { passive: true });
        }

        if (!entry.boundPlay) {
            entry.boundPlay = true;
            const tryResume = () => {
                if (entry.ctx.state === 'suspended') {
                    entry.ctx.resume().catch(() => {});
                }
            };
            vidEl.addEventListener('play', () => {
                if (whisperSession.active && whisperSession.video === vidEl) tryResume();
            }, { passive: true });
            window.addEventListener('pointerdown', tryResume, { passive: true });
            window.addEventListener('keydown', tryResume, { passive: true });
        }

        if (entry.ctx.state === 'suspended') {
            entry.ctx.resume().catch(() => {});
        }
        if (token !== whisperStartSeq) return;

        whisperSession = { active: true, videoId, pendingVideoId: '', sig, video: vidEl, connected: true };
        entry.zeroBatches = 0;
        let batch = [];
        let len = 0;

        entry.proc.onaudioprocess = ev => {
            if (!whisperSession.active || whisperSession.videoId !== videoId || whisperSession.video !== vidEl) return;
            if (vidEl.paused || vidEl.ended) {
                batch = [];
                len = 0;
                return;
            }
            const ch = resampleTo16k(ev.inputBuffer.getChannelData(0), entry.ctx.sampleRate || 16000);
            batch.push(ch);
            len += ch.length;
            if (len >= 2400) {
                const out = new Float32Array(len);
                let o = 0;
                let sum = 0;
                for (let i = 0; i < batch.length; i++) {
                    const b = batch[i];
                    out.set(b, o);
                    o += b.length;
                    for (let j = 0; j < b.length; j++) sum += b[j] * b[j];
                }
                batch = [];
                len = 0;
                const rms = Math.sqrt(sum / out.length);
                if (rms < 0.00001 && !vidEl.muted && (vidEl.volume ?? 1) > 0) {
                    entry.zeroBatches++;
                    if (entry.zeroBatches >= 12) {
                        entry.zeroBatches = 0;
                        refreshEntryAudioSource(vidEl, entry, true);
                    }
                } else {
                    entry.zeroBatches = 0;
                }
                chrome.runtime.sendMessage({
                    action: 'SUPRATUBE_WHISPER_PCM',
                    videoId,
                    samples: Array.from(out),
                    videoTime: Number(vidEl.currentTime) || 0,
                    rms
                }).catch(() => {});
            }
        };

        if (!entry.connected) {
            entry.src.connect(entry.proc);
            entry.proc.connect(entry.mute);
            entry.connected = true;
        }
    }

    const onWhisperCmd = e => {
        if (!isRuntimeAlive()) {
            teardown();
            return;
        }
        const d = e?.detail;
        if (!d || typeof d !== 'object') return;
        if (d.action === 'start') {
            void startWhisperCapture(d);
        } else if (d.action === 'stop') {
            stopWhisperCapture(d.videoId || '');
        } else if (d.action === 'transcribe_segment' && d.videoId && d.pcm16B64) {
            const emitSegRejected = reason => {
                window.dispatchEvent(new CustomEvent('supratube-whisper-evt', {
                    detail: {
                        kind: 'segment_rejected',
                        videoId: d.videoId,
                        segId: d.segId || '',
                        workerIndex: Number.isInteger(d.workerIndex) ? d.workerIndex : 0,
                        error: reason || 'segment rejected'
                    }
                }));
            };
            try {
                chrome.runtime.sendMessage(
                    {
                        action: 'SUPRATUBE_WHISPER_SEGMENT',
                        videoId: d.videoId,
                        workerIndex: Number.isInteger(d.workerIndex) ? d.workerIndex : 0,
                        segId: d.segId || '',
                        startSec: Number(d.startSec) || 0,
                        endSec: Number(d.endSec) || 0,
                        validStartSec: d.validStartSec,
                        validEndSec: d.validEndSec,
                        fastFirst: Boolean(d.fastFirst),
                        pcm16B64: d.pcm16B64
                    },
                    resp => {
                        const le = chrome.runtime.lastError;
                        if (le || !resp?.ok) {
                            emitSegRejected(le?.message || resp?.error || 'segment rejected');
                        }
                    }
                );
            } catch (err) {
                emitSegRejected(err?.message || 'segment rejected');
            }
        } else if (d.action === 'reset' && d.videoId && whisperSession.videoId === d.videoId) {
            try {
                chrome.runtime.sendMessage({ action: 'SUPRATUBE_WHISPER_RESET', videoId: d.videoId }).catch(() => {});
            } catch {}
        }
    };
    window.addEventListener('supratube-whisper-cmd', onWhisperCmd);

    const onRuntimeMessage = (msg, _sender, sendResponse) => {
        if (msg?.action === 'SUPRATUBE_PING') {
            sendResponse?.({ ok: true });
            return false;
        }
        if (msg?.action === 'SUPRATUBE_WHISPER_EVENT' && msg.payload) {
            if (msg.payload.kind === 'same_language' && !msg.payload.manualForce) {
                stopWhisperCapture(msg.payload.videoId || '');
            }
            window.dispatchEvent(new CustomEvent('supratube-whisper-evt', { detail: msg.payload }));
        }
    };

    try {
        chrome.runtime.onMessage.addListener(onRuntimeMessage);
    } catch {
        // Ignorar si la extensión acaba de recargarse.
    }

    function teardown() {
        stopWhisperCapture();
        window.removeEventListener?.('supratube-bridge-http', onBridgeHttp);
        window.removeEventListener?.('supratube-bridge-abort', onBridgeAbort);
        window.removeEventListener?.('supratube-whisper-cmd', onWhisperCmd);
        try { chrome.storage.onChanged.removeListener?.(onStorageChanged); } catch {}
        try { chrome.runtime.onMessage.removeListener?.(onRuntimeMessage); } catch {}
        if (window.__supratubeContentTeardown === teardown) {
            window.__supratubeContentTeardown = null;
        }
    }
    window.__supratubeContentTeardown = teardown;

    try {
        chrome.runtime.sendMessage({ action: 'SUPRATUBE_INIT_TAB' }, () => {
            void chrome.runtime.lastError;
        });
    } catch {
        // Ignorar si el contexto de la extensión acaba de recargarse.
    }
})();
