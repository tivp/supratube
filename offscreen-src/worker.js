import * as ort from 'onnxruntime-web';
import { env, AutoModelForSpeechSeq2Seq, AutoProcessor, AutoTokenizer, LogitsProcessor, LogitsProcessorList } from '@huggingface/transformers';
import { fromUrls as parakeetFromUrls } from 'parakeet.js';
import {
    filterWhisperText,
    stripCaptionOverlap,
    LanguageVoter,
    computeLangSoftmax,
    selectRealtimeAsrSpec,
    normalizeAsrEngine,
    normalizeAiAudioLang,
    detectTranscriptTextLang,
    trimIncompleteStreamingText,
    findBestSilenceCutSample,
    computeAdaptiveSpeechThreshold,
    gentleConditionPcm,
    SileroStreamingVadState,
    segmentTraditionalYouTubeCues,
    decodePcm16Base64ToFloat32,
    extractSpeechSpansFromProbs,
    splitParakeetWordsToSpans,
    alignWordsToVoiceDensity,
    projectWordTimingsToText
} from './whisper-utils.js';

const VENDOR = new URL('./vendor/', self.location.href).href;
const ASYNCIFY = {
    mjs: `${VENDOR}ort-wasm-simd-threaded.asyncify.mjs`,
    wasm: `${VENDOR}ort-wasm-simd-threaded.asyncify.wasm`
};

env.allowLocalModels = false;
env.allowRemoteModels = true;
env.useBrowserCache = true;
env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = ASYNCIFY;
ort.env.wasm.wasmPaths = ASYNCIFY;
ort.env.wasm.numThreads = 1;

const SR = 16000;
const S = sec => Math.round(sec * SR);
const MIN_FIRST_WINDOW = S(0.65);
const SOFT_CUT_WINDOW = S(2.4);
const MAX_WINDOW = S(4.2);
const OVERLAP = S(0.40);
const PAUSE_FINAL = S(0.32);
const PRE_ROLL = S(0.32);
const INTERIM_STEP = S(0.55);
const ASR_CACHE_DB = 'supratube-sherpa-models-v1';
const ASR_CACHE_STORE = 'files';
const MYMEMORY_CONTACT = 'supratube.ext.translator@gmail.com';

class LangDetectProcessor extends LogitsProcessor {
    constructor(genCfg, forced) {
        super();
        this.langs = Object.entries(genCfg.lang_to_id).map(([tok, id]) => [tok.slice(2, -2), id]);
        this.langToId = Object.fromEntries(this.langs);
        this.transcribeId = genCfg.task_to_id.transcribe;
        this.noTsId = genCfg.no_timestamps_token_id;
        this.forced = forced && this.langToId[forced] != null ? forced : null;
        this.result = null;
        this.tokenProbs = [];
    }

    _call(inputIds, logits) {
        const step = inputIds[0].length;
        const data = logits.data;
        if (step === 1) {
            const info = computeLangSoftmax(data, this.langs, this.forced);
            this.result = { lang: info.chosen, detected: info.detected, conf: info.conf, lockedConf: info.lockedConf };
            data.fill(-Infinity);
            data[this.langToId[info.chosen]] = 0;
        } else if (step === 2) {
            data.fill(-Infinity);
            data[this.transcribeId] = 0;
        } else if (step === 3) {
            data.fill(-Infinity);
            data[this.noTsId] = 0;
        } else if (step >= 4) {
            let maxLogit = -Infinity;
            for (let i = 0; i < data.length; i++) {
                if (data[i] > maxLogit) maxLogit = data[i];
            }
            let sumExp = 0;
            for (let i = 0; i < data.length; i++) {
                if (data[i] > maxLogit - 25) sumExp += Math.exp(data[i] - maxLogit);
            }
            const topProb = sumExp > 0 ? 1 / sumExp : 0;
            this.tokenProbs.push(topProb);
        }
        return logits;
    }

    get avgTokenProb() {
        if (!this.tokenProbs.length) return 1;
        let sum = 0;
        for (let i = 0; i < this.tokenProbs.length; i++) sum += this.tokenProbs[i];
        return +(sum / this.tokenProbs.length).toFixed(3);
    }
}

let activeEngine = '';
let activeModelLang = '';
let preferredEngine = 'turbo';

let model = null;
let processor = null;
let tokenizer = null;
let parakeetModel = null;

let googleRateLimitedUntil = 0;

let sileroSession = null;
let sileroInitPromise = null;
let sileroState = new Float32Array(2 * 1 * 128);
let sileroContext = new Float32Array(64);
let sileroSr = null;
const sileroVad = new SileroStreamingVadState({ onset: 0.24, offset: 0.14, minSpeechFrames: 4, minSilenceFrames: 18 });
let vadResidual = new Float32Array(0);
let utteranceConfirmedByVad = false;
let pcmChain = Promise.resolve();
let gpuInfoPromise = null;
let hasEmittedReadyForVid = false;
let hasEmittedCaptionForVid = false;

let loadedKey = '';
let loading = null;
let loadingKey = '';

let activeVideoId = '';
let targetLang = 'es';
let requestedSpokenLang = '';
let requestedAiAudioLang = 'auto';
let manualForce = false;
let stopped = false;

let chunks = [];
let total = 0;
let committed = 0;
let utteranceStart = null;
let lastSpeechEnd = -1;
let lastFinalEnd = 0;
let lastInferEnd = 0;
let prevUtteranceEnd = 0;
let prevCommittedRaw = '';
let lastVideoTime = 0;
let noiseFloor = 0.0015;
let busy = false;

const voter = new LanguageVoter();
const transCache = new Map();

function openAsrCacheDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise(resolve => {
        try {
            const req = indexedDB.open(ASR_CACHE_DB, 1);
            req.onupgradeneeded = ev => {
                const db = ev.target.result;
                if (!db.objectStoreNames.contains(ASR_CACHE_STORE)) {
                    db.createObjectStore(ASR_CACHE_STORE);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

const IDB_CHUNK_BYTES = 16 * 1024 * 1024;

function idbReq(request) {
    return new Promise(resolve => {
        try {
            request.onsuccess = () => resolve(request.result ?? null);
            request.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

async function idbGetBytes(key) {
    const db = await openAsrCacheDb();
    if (!db) return null;
    try {
        const tx = db.transaction([ASR_CACHE_STORE], 'readonly');
        const store = tx.objectStore(ASR_CACHE_STORE);
        const meta = await idbReq(store.get(key));
        if (!meta) return null;
        if (meta instanceof ArrayBuffer || ArrayBuffer.isView(meta)) {
            return meta.byteLength <= IDB_CHUNK_BYTES ? new Uint8Array(meta) : null;
        }
        const chunkCount = Number(meta.chunkCount) || 0;
        const totalBytes = Number(meta.totalBytes) || 0;
        if (chunkCount <= 0 || totalBytes <= 0) return null;
        const out = new Uint8Array(totalBytes);
        let offset = 0;
        for (let i = 0; i < chunkCount; i++) {
            const part = await idbReq(store.get(`${key}#${i}`));
            if (!part) return null;
            const u8 = new Uint8Array(part);
            if (offset + u8.byteLength > totalBytes) return null;
            out.set(u8, offset);
            offset += u8.byteLength;
        }
        return offset === totalBytes ? out : null;
    } catch {
        return null;
    }
}

async function idbPutBytes(key, u8) {
    const db = await openAsrCacheDb();
    if (!db) return;
    const totalBytes = u8.byteLength;
    const chunkCount = Math.max(1, Math.ceil(totalBytes / IDB_CHUNK_BYTES));
    try {
        for (let i = 0; i < chunkCount; i++) {
            const start = i * IDB_CHUNK_BYTES;
            const end = Math.min(totalBytes, start + IDB_CHUNK_BYTES);
            const sliceBuf = u8.buffer.slice(u8.byteOffset + start, u8.byteOffset + end);
            await new Promise(resolve => {
                try {
                    const tx = db.transaction([ASR_CACHE_STORE], 'readwrite');
                    tx.objectStore(ASR_CACHE_STORE).put(sliceBuf, `${key}#${i}`);
                    tx.oncomplete = () => resolve();
                    tx.onerror = () => resolve();
                } catch {
                    resolve();
                }
            });
        }
        await new Promise(resolve => {
            try {
                const tx = db.transaction([ASR_CACHE_STORE], 'readwrite');
                tx.objectStore(ASR_CACHE_STORE).put({ chunkCount, totalBytes }, key);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch {
                resolve();
            }
        });
    } catch {}
}

async function fetchHfFileCached(repoId, file, progressCallback) {
    const cacheKey = `hf:${repoId}:${file}`;
    const cached = await idbGetBytes(cacheKey);
    if (cached?.byteLength) {
        progressCallback({ file, status: 'progress', loaded: cached.byteLength, total: cached.byteLength });
        progressCallback({ file, status: 'done', loaded: cached.byteLength, total: cached.byteLength });
        return cached;
    }
    const url = `https://huggingface.co/${repoId}/resolve/main/${file}`;
    const resp = await fetch(url);
    if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} descargando ${repoId}/${file}`);
    }
    const lenHdr = Number(resp.headers.get('content-length')) || 0;
    const reader = resp.body?.getReader?.();
    if (!reader) {
        const u8 = new Uint8Array(await resp.arrayBuffer());
        await idbPutBytes(cacheKey, u8);
        return u8;
    }
    let loaded = 0;
    let out = lenHdr > 0 ? new Uint8Array(lenHdr) : null;
    const parts = lenHdr > 0 ? null : [];
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (out) {
            if (loaded + value.byteLength > out.byteLength) {
                const grown = new Uint8Array(Math.max(out.byteLength * 2, loaded + value.byteLength));
                grown.set(out.subarray(0, loaded), 0);
                out = grown;
            }
            out.set(value, loaded);
        } else {
            parts.push(value);
        }
        loaded += value.byteLength;
        if (lenHdr > 0) {
            progressCallback({ file, status: 'progress', loaded, total: lenHdr });
        }
    }
    if (!out) {
        out = new Uint8Array(loaded);
        let offset = 0;
        for (let i = 0; i < parts.length; i++) {
            out.set(parts[i], offset);
            offset += parts[i].byteLength;
            parts[i] = null;
        }
        parts.length = 0;
    } else if (loaded < out.byteLength) {
        out = out.slice(0, loaded);
    }
    progressCallback({ file, status: 'done', loaded, total: loaded || lenHdr });
    await idbPutBytes(cacheKey, out);
    return out;
}

async function ensureSileroSession() {
    if (sileroSession) return sileroSession;
    if (!sileroInitPromise) {
        sileroInitPromise = (async () => {
            try {
                const resp = await fetch(`${VENDOR}silero_vad.onnx`);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const bytes = new Uint8Array(await resp.arrayBuffer());
                sileroSr = new ort.Tensor('int64', BigInt64Array.from([16000n]), []);
                sileroSession = await ort.InferenceSession.create(bytes, {
                    executionProviders: ['wasm'],
                    graphOptimizationLevel: 'all'
                });
                return sileroSession;
            } catch {
                sileroInitPromise = null;
                return null;
            }
        })();
    }
    return sileroInitPromise;
}

async function evalSileroFrame(frame512) {
    if (!sileroSession) return 0;
    const win = new Float32Array(64 + 512);
    win.set(sileroContext, 0);
    win.set(frame512, 64);
    sileroContext.set(frame512.subarray(512 - 64));
    const out = await sileroSession.run({
        input: new ort.Tensor('float32', win, [1, 576]),
        state: new ort.Tensor('float32', sileroState, [2, 1, 128]),
        sr: sileroSr
    });
    sileroState = new Float32Array(out.stateN.data);
    return out.output.data[0];
}

async function disposePreviousModels() {
    if (parakeetModel) {
        try { await parakeetModel.encoderSession?.release?.(); } catch {}
        try { await parakeetModel.joinerSession?.release?.(); } catch {}
        parakeetModel = null;
    }
    if (model) {
        try { await model.dispose?.(); } catch {}
        model = null;
        processor = null;
        tokenizer = null;
    }
}

function resetAudioState(clearOverlap = true) {
    chunks = [];
    total = 0;
    committed = 0;
    utteranceStart = null;
    lastSpeechEnd = -1;
    lastFinalEnd = 0;
    lastInferEnd = 0;
    prevUtteranceEnd = 0;
    lastVideoTime = 0;
    noiseFloor = 0.0015;
    sileroState.fill(0);
    sileroContext.fill(0);
    sileroVad.reset();
    vadResidual = new Float32Array(0);
    utteranceConfirmedByVad = false;
    if (clearOverlap) prevCommittedRaw = '';
}

function setBoundedTrans(key, val) {
    if (transCache.has(key)) transCache.delete(key);
    while (transCache.size >= 120) {
        transCache.delete(transCache.keys().next().value);
    }
    transCache.set(key, val);
}

function detectWebGpuCapabilities() {
    if (!gpuInfoPromise) {
        gpuInfoPromise = (async () => {
            try {
                const adapter = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
                return {
                    gpu: Boolean(adapter),
                    hasShaderF16: Boolean(adapter?.features?.has?.('shader-f16'))
                };
            } catch {
                return { gpu: false, hasShaderF16: false };
            }
        })();
    }
    return gpuInfoPromise;
}

async function initModel(spokenHint = '', enginePref = preferredEngine, { silent = false } = {}) {
    if (loading) {
        await loading.catch(() => {});
    }

    const loadRun = (async () => {
        const [{ gpu, hasShaderF16 }] = await Promise.all([
            detectWebGpuCapabilities(),
            ensureSileroSession()
        ]);
        if (stopped) return;

        const effectiveHint = requestedAiAudioLang !== 'auto' ? requestedAiAudioLang : spokenHint;
        const spec = selectRealtimeAsrSpec(effectiveHint, gpu, enginePref, hasShaderF16);
        const primaryId = spec.candidates[0]?.id || spec.primaryEngine;
        // All bundled Whisper / Parakeet models are multilingual: never dispose & reload weights just because spoken language changed.
        const desiredKey = `${primaryId}:${spec.primaryEngine}:${gpu ? 'webgpu' : 'wasm'}`;
        if ((parakeetModel || model) && loadedKey === desiredKey) {
            activeModelLang = spec.lang === 'auto' ? '' : (spec.lang || '');
            if (!silent) {
                hasEmittedReadyForVid = true;
                self.postMessage({
                    kind: 'ready',
                    videoId: activeVideoId,
                    engine: activeEngine,
                    lang: activeModelLang || (effectiveHint || 'auto'),
                    model: loadedKey
                });
            }
            return;
        }

        loadingKey = desiredKey;
        const t0 = performance.now();
        const shouldSuppressUiProgress = () => Boolean(silent || hasEmittedReadyForVid || hasEmittedCaptionForVid);

        let lastErr = null;
        for (const cand of spec.candidates) {
            let lastPct = -1;
            const files = new Map();
            const progress_callback = p => {
                if (shouldSuppressUiProgress() || !p?.file) return;
                if (p.status === 'progress') files.set(p.file, [p.loaded, p.total]);
                else if (p.status === 'done') {
                    const f = files.get(p.file);
                    if (f) files.set(p.file, [f[1], f[1]]);
                }
                let loaded = 0;
                let tot = 0;
                for (const [l, t] of files.values()) {
                    if (t > 0) {
                        loaded += Math.min(l, t);
                        tot += t;
                    }
                }
                if (tot < 1048576) return;
                const pct = Math.min(99, Math.max(1, Math.round((loaded / tot) * 100)));
                if (pct >= lastPct + 5) {
                    lastPct = pct;
                    self.postMessage({
                        kind: 'progress',
                        videoId: activeVideoId,
                        pct,
                        mbLoaded: +(loaded / 1048576).toFixed(1),
                        mbTotal: +(tot / 1048576).toFixed(1)
                    });
                }
            };

            try {
                if (cand.engine === 'parakeet') {
                    await disposePreviousModels();
                    let [encBytes, decBytes, tokBytes] = await Promise.all(
                        cand.files.map(fname => fetchHfFileCached(cand.id, fname, progress_callback))
                    );
                    const encUrl = URL.createObjectURL(new Blob([encBytes]));
                    const decUrl = URL.createObjectURL(new Blob([decBytes]));
                    const tokUrl = URL.createObjectURL(new Blob([tokBytes]));
                    encBytes = null;
                    decBytes = null;
                    tokBytes = null;
                    if (!shouldSuppressUiProgress()) {
                        self.postMessage({ kind: 'progress', videoId: activeVideoId, pct: 99, phase: 'compiling' });
                    }
                    try {
                        ort.env.wasm.wasmPaths = ASYNCIFY;
                        ort.env.wasm.numThreads = 1;
                        parakeetModel = await parakeetFromUrls({
                            encoderUrl: encUrl,
                            decoderUrl: decUrl,
                            tokenizerUrl: tokUrl,
                            backend: 'wasm',
                            wasmPaths: ASYNCIFY,
                            preprocessorBackend: 'js',
                            cpuThreads: 1,
                            enableProfiling: false
                        });
                    } finally {
                        try { URL.revokeObjectURL(encUrl); } catch {}
                        try { URL.revokeObjectURL(decUrl); } catch {}
                        try { URL.revokeObjectURL(tokUrl); } catch {}
                    }
                    activeEngine = 'parakeet';
                    activeModelLang = cand.lang || 'auto';
                    loadedKey = desiredKey;
                } else {
                    await disposePreviousModels();
                    env.backends.onnx.wasm.wasmPaths = ASYNCIFY;
                    env.backends.onnx.wasm.numThreads = 1;
                    const m = await AutoModelForSpeechSeq2Seq.from_pretrained(cand.id, {
                        device: cand.device,
                        dtype: cand.dtype,
                        session_options: cand.session_options,
                        progress_callback
                    });
                    if (!shouldSuppressUiProgress()) {
                        self.postMessage({ kind: 'progress', videoId: activeVideoId, pct: 99, phase: 'compiling' });
                    }
                    processor = await AutoProcessor.from_pretrained(cand.id);
                    tokenizer = await AutoTokenizer.from_pretrained(cand.id);
                    model = m;
                    activeEngine = 'whisper';
                    activeModelLang = cand.lang || '';
                    loadedKey = desiredKey;
                }

                if (!silent) {
                    hasEmittedReadyForVid = true;
                    self.postMessage({
                        kind: 'ready',
                        videoId: activeVideoId,
                        engine: activeEngine,
                        lang: activeModelLang || 'auto',
                        backend: cand.device,
                        model: cand.id,
                        loadMs: Math.round(performance.now() - t0)
                    });
                }
                return;
            } catch (err) {
                await disposePreviousModels();
                lastErr = err;
            }
        }
        self.postMessage({ kind: 'error', videoId: activeVideoId, error: String(lastErr?.message || lastErr) });
    })();

    const tracked = loadRun.finally(() => {
        if (loading === tracked) {
            loading = null;
            loadingKey = '';
        }
    });
    loading = tracked;

    return tracked;
}

async function inferSamples(samples, forced) {
    if (activeEngine === 'parakeet' && parakeetModel) {
        const out = await parakeetModel.transcribe(samples, SR, {
            returnTimestamps: true,
            returnConfidences: false,
            enableProfiling: false
        });
        const text = String(out?.utterance_text || '').trim();
        const detected = forced || detectTranscriptTextLang(text, requestedSpokenLang || activeModelLang || 'en') || 'en';
        return {
            text,
            words: Array.isArray(out?.words) ? out.words : [],
            avgTokenProb: 0.95,
            lang: detected,
            detected,
            conf: 0.92,
            lockedConf: forced ? 0.92 : null
        };
    }
    const feats = await processor(samples);
    const lp = new LangDetectProcessor(model.generation_config, forced);
    const list = new LogitsProcessorList();
    list.push(lp);
    const out = await model.generate({
        inputs: feats.input_features,
        decoder_input_ids: [model.generation_config.decoder_start_token_id],
        logits_processor: list,
        max_new_tokens: 192,
        no_repeat_ngram_size: 4,
        repetition_penalty: 1.06
    });
    const text = (tokenizer.batch_decode(out, { skip_special_tokens: true })[0] || '').trim();
    return { text, avgTokenProb: lp.avgTokenProb, ...(lp.result || { lang: 'en', detected: 'en', conf: 0 }) };
}

function extractWindow(from, to) {
    const out = new Float32Array(Math.max(0, to - from));
    for (const c of chunks) {
        if (c.end <= from || c.start >= to) continue;
        const a = Math.max(from, c.start);
        const b = Math.min(to, c.end);
        out.set(c.pcm.subarray(a - c.start, b - c.start), a - from);
    }
    return gentleConditionPcm(out);
}

async function translateCached(text, from, to) {
    const clean = String(text || '').trim();
    if (!clean) return '';
    const baseFrom = String(from || '').replace(/^[-_]+/, '').split('-')[0].toLowerCase();
    const baseTo = String(to || 'es').replace(/^[-_]+/, '').split('-')[0].toLowerCase();
    if (!baseTo || baseTo === 'none' || baseTo === 'raw' || baseTo === 'und' || baseTo === 'auto' || (baseFrom && baseFrom === baseTo)) {
        return clean;
    }
    const apiTo = baseTo === 'zh' ? 'zh-CN' : baseTo;

    const key = `auto:${apiTo}:${clean}`;
    if (transCache.has(key)) return transCache.get(key);

    if (Date.now() >= googleRateLimitedUntil) {
        let saw429 = false;
        for (const client of ['it', 'at', 'gtx']) {
            try {
                const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=${client}&sl=auto&tl=${encodeURIComponent(apiTo)}&dt=t&q=${encodeURIComponent(clean)}`;
                const r = await fetch(gtxUrl);
                if (r.ok) {
                    const j = await r.json();
                    const joined = Array.isArray(j?.[0]) ? j[0].map(s => s?.[0] || '').join('').trim() : '';
                    if (joined) {
                        setBoundedTrans(key, joined);
                        return joined;
                    }
                } else if (r.status === 429) {
                    saw429 = true;
                }
            } catch {}
        }

        try {
            const c5Url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(apiTo)}&q=${encodeURIComponent(clean)}`;
            const r2 = await fetch(c5Url);
            if (r2.ok) {
                const j2 = await r2.json();
                const out = Array.isArray(j2) ? String(j2[0] || '').trim() : String(j2 || '').trim();
                if (out) {
                    setBoundedTrans(key, out);
                    return out;
                }
            } else if (r2.status === 429) {
                saw429 = true;
            }
        } catch {}

        if (saw429) {
            googleRateLimitedUntil = Date.now() + 60_000;
        }
    }

    try {
        const mmPair = `${baseFrom && baseFrom !== 'auto' ? (baseFrom === 'zh' ? 'zh-CN' : baseFrom) : 'autodetect'}|${apiTo}`;
        const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(mmPair)}&de=${encodeURIComponent(MYMEMORY_CONTACT)}`;
        const r3 = await fetch(mmUrl);
        if (r3.ok) {
            const j3 = await r3.json();
            const out3 = String(j3?.responseData?.translatedText || '').trim();
            if (out3 && !/MYMEMORY WARNING/i.test(out3)) {
                setBoundedTrans(key, out3);
                return out3;
            }
        }
    } catch {}

    return clean;
}

let sessionToken = 0;

async function translateCueListCached(cues, fromLang, toLang) {
    const cleanCues = Array.isArray(cues) ? cues.filter(c => String(c?.text || '').trim()) : [];
    if (!cleanCues.length) return [];
    const baseFrom = String(fromLang || '').replace(/^[-_]+/, '').split('-')[0].toLowerCase();
    const baseTo = String(toLang || 'es').replace(/^[-_]+/, '').split('-')[0].toLowerCase();
    if (!baseTo || baseTo === 'none' || baseTo === 'raw' || baseTo === 'und' || baseTo === 'auto' || (baseFrom && baseFrom === baseTo)) {
        return cleanCues;
    }
    const apiTo = baseTo === 'zh' ? 'zh-CN' : baseTo;

    const resolved = new Array(cleanCues.length);
    const missIdxs = [];
    for (let i = 0; i < cleanCues.length; i++) {
        const clean = String(cleanCues[i].text || '').replace(/\r?\n/g, ' ').trim();
        const key = `auto:${apiTo}:${clean}`;
        if (transCache.has(key)) {
            const tr = transCache.get(key) || clean;
            resolved[i] = {
                ...cleanCues[i],
                text: tr,
                words: projectWordTimingsToText(cleanCues[i].words, tr, cleanCues[i].startSec, cleanCues[i].endSec)
            };
        } else {
            missIdxs.push(i);
        }
    }
    if (!missIdxs.length) return resolved;

    if (missIdxs.length === 1) {
        const idx = missIdxs[0];
        const c = cleanCues[idx];
        const tr = (await translateCached(c.text, baseFrom, baseTo)) || c.text;
        resolved[idx] = {
            ...c,
            text: tr,
            words: projectWordTimingsToText(c.words, tr, c.startSec, c.endSec)
        };
        return resolved;
    }

    const joined = missIdxs.map(i => String(cleanCues[i].text || '').replace(/\r?\n/g, ' ').trim()).join('\n');
    const translatedJoined = await translateCached(joined, baseFrom, baseTo);
    const lines = String(translatedJoined || '').split(/\r?\n/);
    if (lines.length === missIdxs.length && lines.every(l => l.trim().length > 0)) {
        for (let k = 0; k < missIdxs.length; k++) {
            const idx = missIdxs[k];
            const c = cleanCues[idx];
            const rawClean = String(c.text || '').replace(/\r?\n/g, ' ').trim();
            const tr = lines[k].trim() || rawClean;
            setBoundedTrans(`auto:${baseTo}:${rawClean}`, tr);
            resolved[idx] = {
                ...c,
                text: tr,
                words: projectWordTimingsToText(c.words, tr, c.startSec, c.endSec)
            };
        }
        return resolved;
    }

    for (let k = 0; k < missIdxs.length; k++) {
        const idx = missIdxs[k];
        const c = cleanCues[idx];
        const tr = (await translateCached(c.text, baseFrom, baseTo)) || c.text;
        resolved[idx] = {
            ...c,
            text: tr,
            words: projectWordTimingsToText(c.words, tr, c.startSec, c.endSec)
        };
    }
    return resolved;
}

async function runIsolatedSileroVadOnSegment(pcm) {
    if (!pcm?.length) return { spans: [], probs: [] };
    await ensureSileroSession();
    const probs = [];
    if (sileroSession) {
        let state = new Float32Array(2 * 1 * 128);
        const ctx = new Float32Array(64);
        const win = new Float32Array(64 + 512);
        for (let off = 0; off + 512 <= pcm.length; off += 512) {
            if (stopped) return { spans: [], probs: [] };
            const frame = pcm.subarray(off, off + 512);
            win.set(ctx, 0);
            win.set(frame, 64);
            ctx.set(frame.subarray(512 - 64));
            const out = await sileroSession.run({
                input: new ort.Tensor('float32', win, [1, 576]),
                state: new ort.Tensor('float32', state, [2, 1, 128]),
                sr: sileroSr
            });
            state = new Float32Array(out.stateN.data);
            probs.push(Number(out.output.data[0]) || 0);
        }
    } else {
        for (let off = 0; off + 512 <= pcm.length; off += 512) {
            let sum = 0;
            const end = off + 512;
            for (let j = off; j < end; j++) sum += pcm[j] * pcm[j];
            const rms = Math.sqrt(sum / 512);
            probs.push(rms > 0.0035 ? 0.8 : 0.05);
        }
    }
    return { spans: extractSpeechSpansFromProbs(probs, pcm), probs };
}

async function transcribeAudioSegment(msg) {
    const runVid = String(msg.videoId || '');
    if (loading) await loading.catch(() => {});
    if (!stopped && runVid === activeVideoId && !parakeetModel && !model) {
        await initModel(requestedSpokenLang, preferredEngine, { silent: false }).catch(() => {});
    }
    if (stopped || !runVid || runVid !== activeVideoId) return;
    if (!parakeetModel && !model) {
        self.postMessage({ kind: 'error', videoId: runVid, error: 'El modelo local de IA no pudo cargarse' });
        return;
    }

    const pcm = msg.pcm instanceof Float32Array ? msg.pcm : decodePcm16Base64ToFloat32(msg.pcm16B64 || '');
    const segStartSec = Number(msg.startSec) || 0;
    const segEndSec = Number(msg.endSec) || +(segStartSec + pcm.length / SR).toFixed(2);
    const validStartSec = Number.isFinite(Number(msg.validStartSec)) ? Number(msg.validStartSec) : segStartSec;
    const validEndSec = Number.isFinite(Number(msg.validEndSec)) ? Number(msg.validEndSec) : segEndSec;

    const vadOut = pcm.length >= 512 ? await runIsolatedSileroVadOnSegment(pcm) : { spans: [], probs: [] };
    const spans = vadOut.spans || [];
    const vadProbs = vadOut.probs || [];
    if (stopped || runVid !== activeVideoId) return;

    const rawSpans = [];
    let detectedLang = voter.locked || (requestedAiAudioLang !== 'auto' ? requestedAiAudioLang : requestedSpokenLang) || '';
    let prevSpanClean = '';
    let prevEndSample = -1;
    let lastPartialPostAt = 0;

    const emitPartialPreview = async spanList => {
        const firstCues = segmentTraditionalYouTubeCues(spanList, { maxCueChars: 68, maxLineChars: 40, maxMergeGapSec: 0.28 })
            .filter(c => c.endSec > validStartSec + 0.12 && c.startSec < validEndSec + 0.25)
            .map(c => ({
                ...c,
                startSec: +Math.max(0, c.startSec).toFixed(2),
                endSec: +Math.max(0.05, c.endSec).toFixed(2)
            }));
        if (!firstCues.length) return;
        const firstText = firstCues.map(c => c.text).join(' ');
        const firstLang = requestedAiAudioLang !== 'auto'
            ? requestedAiAudioLang
            : (activeEngine === 'parakeet' ? detectTranscriptTextLang(firstText, detectedLang || 'en') : (voter.locked || detectedLang || 'en'));
        const firstTranslated = await translateCueListCached(firstCues, firstLang, targetLang);
        if (stopped || runVid !== activeVideoId || !firstTranslated.length) return;
        const coveredEndSec = spanList.length
            ? +Math.max(...spanList.map(s => Number(s.endSec) || 0)).toFixed(2)
            : validStartSec;
        lastPartialPostAt = Date.now();
        hasEmittedCaptionForVid = true;
        self.postMessage({
            kind: 'srt_segment',
            partial: true,
            videoId: runVid,
            segId: String(msg.segId || ''),
            startSec: segStartSec,
            endSec: segEndSec,
            validStartSec,
            validEndSec,
            coveredEndSec,
            lang: firstLang,
            engine: activeEngine,
            cues: firstTranslated.map(c => ({
                start: c.startSec,
                end: c.endSec,
                text: c.text,
                ...(Array.isArray(c.words) && c.words.length ? { words: c.words } : {})
            }))
        });
    };

    for (let i = 0; i < spans.length; i++) {
        if (stopped || runVid !== activeVideoId) return;
        const { startSample, endSample, voiceStartSample, voiceEndSample, continuedFromPrev } = spans[i];
        const vStart = Number.isFinite(voiceStartSample) ? voiceStartSample : startSample;
        const vEnd = Number.isFinite(voiceEndSample) ? voiceEndSample : endSample;
        const spanPcm = gentleConditionPcm(pcm.subarray(startSample, endSample));
        const absStartSec = +(segStartSec + vStart / SR).toFixed(2);
        const absEndSec = +(segStartSec + vEnd / SR).toFixed(2);

        const forced = requestedAiAudioLang !== 'auto'
            ? requestedAiAudioLang
            : voter.forcedLanguage();

        if (
            (msg.fastFirst || msg.streamPartials) &&
            (endSample - startSample) > Math.round(SR * 2.8) &&
            (i === 0 || Date.now() - lastPartialPostAt >= 120)
        ) {
            const previewCut = findBestSilenceCutSample(
                [{ start: 0, end: pcm.length, pcm }],
                startSample + Math.round(SR * 1.4),
                Math.min(endSample - Math.round(SR * 0.7), startSample + Math.round(SR * 2.2)),
                startSample + Math.round(SR * 1.8)
            );
            const prevRes = await inferSamples(gentleConditionPcm(pcm.subarray(startSample, previewCut)), forced);
            if (stopped || runVid !== activeVideoId) return;
            if ((prevRes.avgTokenProb ?? 1) >= 0.22) {
                const pExpected = prevRes.lang || forced || requestedSpokenLang || '';
                const pClean = filterWhisperText(prevRes.text, pExpected);
                if (pClean) {
                    const pVoiceEnd = Math.min(vEnd, previewCut);
                    const pAbsEnd = +(segStartSec + pVoiceEnd / SR).toFixed(2);
                    const previewSpans = Array.isArray(prevRes.words) && prevRes.words.length > 1
                        ? splitParakeetWordsToSpans(prevRes.words, pClean, +(segStartSec + startSample / SR).toFixed(2), pAbsEnd, pExpected)
                        : [{
                            startSec: absStartSec,
                            endSec: pAbsEnd,
                            text: pClean,
                            words: alignWordsToVoiceDensity(pClean, vadProbs, {
                                frameSize: 512,
                                sampleRate: SR,
                                segStartSec,
                                voiceStartSample: vStart,
                                voiceEndSample: pVoiceEnd,
                                pcm
                            })
                        }];
                    await emitPartialPreview([...rawSpans, ...previewSpans]);
                    if (stopped || runVid !== activeVideoId) return;
                }
            }
        }

        const res = await inferSamples(spanPcm, forced);
        if (stopped || runVid !== activeVideoId) return;

        const confident = (res.avgTokenProb ?? 1) >= 0.22;
        if (confident && res.detected) {
            voter.observe({
                lang: res.detected,
                conf: res.conf,
                lockedConf: res.lockedConf,
                ts: Date.now(),
                silenceMs: 600
            });
            if (res.lang) detectedLang = res.lang;
        }
        if (voter.shouldAbortForSameLanguage(targetLang, manualForce)) {
            stopped = true;
            resetAudioState(true);
            self.postMessage({ kind: 'same_language', videoId: runVid, lang: voter.locked, manualForce });
            return;
        }
        const expectedSpanLang = res.lang || forced || requestedSpokenLang || '';
        const filtered = confident ? filterWhisperText(res.text, expectedSpanLang) : '';
        const overlapsPrev = Boolean(prevSpanClean && (continuedFromPrev || startSample < prevEndSample));
        const clean = overlapsPrev ? (stripCaptionOverlap(prevSpanClean, filtered) || filtered) : filtered;
        if (clean) {
            if (Array.isArray(res.words) && res.words.length > 1 && !overlapsPrev) {
                rawSpans.push(...splitParakeetWordsToSpans(res.words, clean, +(segStartSec + startSample / SR).toFixed(2), +(segStartSec + endSample / SR).toFixed(2), expectedSpanLang));
            } else {
                const spanWords = alignWordsToVoiceDensity(clean, vadProbs, {
                    frameSize: 512,
                    sampleRate: SR,
                    segStartSec,
                    voiceStartSample: vStart,
                    voiceEndSample: vEnd,
                    pcm
                });
                rawSpans.push({ startSec: absStartSec, endSec: absEndSec, text: clean, words: spanWords });
            }
            prevSpanClean = clean;
            prevEndSample = endSample;
            if (
                i < spans.length - 1 &&
                (msg.streamPartials || (i === 0 && msg.fastFirst)) &&
                (i === 0 || Date.now() - lastPartialPostAt >= 140)
            ) {
                await emitPartialPreview(rawSpans);
                if (stopped || runVid !== activeVideoId) return;
            }
        }
    }

    const cues = segmentTraditionalYouTubeCues(rawSpans, { maxCueChars: 68, maxLineChars: 40, maxMergeGapSec: 0.28 });
    const keptCues = cues
        .filter(c => c.endSec > validStartSec + 0.12 && c.startSec < validEndSec + 0.25)
        .map(c => ({
            ...c,
            startSec: +Math.max(0, c.startSec).toFixed(2),
            endSec: +Math.max(0.05, c.endSec).toFixed(2)
        }));

    const joinedText = keptCues.map(c => c.text).join(' ');
    const finalLang = requestedAiAudioLang !== 'auto'
        ? requestedAiAudioLang
        : (activeEngine === 'parakeet' ? detectTranscriptTextLang(joinedText, detectedLang || 'en') : (voter.locked || detectedLang || 'en'));
    const translatedCues = keptCues.length ? await translateCueListCached(keptCues, finalLang, targetLang) : [];
    if (stopped || runVid !== activeVideoId) return;

    hasEmittedCaptionForVid = true;
    self.postMessage({
        kind: 'srt_segment',
        videoId: runVid,
        segId: String(msg.segId || ''),
        startSec: segStartSec,
        endSec: segEndSec,
        validStartSec,
        validEndSec,
        lang: finalLang,
        engine: activeEngine,
        cues: translatedCues.map(c => ({
            start: c.startSec,
            end: c.endSec,
            text: c.text,
            ...(Array.isArray(c.words) && c.words.length ? { words: c.words } : {})
        }))
    });
}

async function maybeInfer(videoTime, runVid) {
    if (busy || stopped || (!model && !parakeetModel) || utteranceStart === null || runVid !== activeVideoId) return;
    const now = total;
    if (lastSpeechEnd <= utteranceStart) return;
    const sinceSpeech = now - lastSpeechEnd;
    const winLen = now - utteranceStart;

    let mode = null;
    let end = now;
    if (sinceSpeech >= PAUSE_FINAL && lastSpeechEnd > lastFinalEnd) {
        mode = 'final';
        end = Math.min(now, lastSpeechEnd + S(0.32));
    } else if (winLen >= SOFT_CUT_WINDOW && sinceSpeech >= S(0.16) && lastSpeechEnd > lastFinalEnd) {
        mode = 'final';
        end = Math.min(now, lastSpeechEnd + S(0.16));
    } else if (winLen >= MAX_WINDOW) {
        mode = 'cut';
        end = findBestSilenceCutSample(chunks, now - S(1.8), now - S(0.25), now);
    } else if (sinceSpeech < PAUSE_FINAL && winLen >= MIN_FIRST_WINDOW && now - lastInferEnd >= INTERIM_STEP) {
        mode = 'interim';
        if (sinceSpeech < S(0.14)) {
            end = findBestSilenceCutSample(
                chunks,
                Math.max(utteranceStart + S(0.8), now - S(0.95)),
                now - S(0.06),
                now
            );
        }
    }
    if (!mode) return;

    busy = true;
    try {
        const t0 = performance.now();
        const forced = requestedAiAudioLang !== 'auto'
            ? requestedAiAudioLang
            : voter.forcedLanguage();
        const res = await inferSamples(extractWindow(utteranceStart, end), forced);
        if (stopped || runVid !== activeVideoId) return;

        const inferMs = Math.round(performance.now() - t0);
        lastInferEnd = now;
        const confident = (res.avgTokenProb ?? 1) >= 0.22;
        if (confident && res.detected) {
            const silMs = ((utteranceStart - prevUtteranceEnd) / SR) * 1000;
            voter.observe({ lang: res.detected, conf: res.conf, lockedConf: res.lockedConf, ts: Date.now(), silenceMs: silMs });
        }

        if (voter.shouldAbortForSameLanguage(targetLang, manualForce)) {
            stopped = true;
            resetAudioState(true);
            self.postMessage({ kind: 'same_language', videoId: runVid, lang: voter.locked, manualForce });
            return;
        }

        const expectedLang = res.lang || forced || requestedSpokenLang || '';
        const filtered = confident ? filterWhisperText(res.text, expectedLang) : '';
        const stabilized = mode === 'interim'
            ? trimIncompleteStreamingText(filtered, sinceSpeech < S(0.14))
            : filtered;
        const clean = prevCommittedRaw ? (stripCaptionOverlap(prevCommittedRaw, stabilized) || stabilized) : stabilized;
        const translated = clean ? await translateCached(clean, res.lang, targetLang) : '';
        if (stopped || runVid !== activeVideoId) return;

        if (translated) {
            hasEmittedCaptionForVid = true;
            self.postMessage({
                kind: 'caption',
                videoId: runVid,
                mode,
                engine: activeEngine,
                raw: clean,
                lang: res.lang,
                locked: voter.locked || res.lang,
                translated,
                inferMs,
                videoTime
            });
        }

        if (mode === 'final') {
            lastFinalEnd = lastSpeechEnd;
            prevUtteranceEnd = lastSpeechEnd;
            committed = Math.min(end, lastSpeechEnd + S(0.08));
            utteranceStart = null;
            utteranceConfirmedByVad = false;
            if (clean) prevCommittedRaw = clean;
        } else if (mode === 'cut') {
            if (clean) prevCommittedRaw = clean;
            committed = findBestSilenceCutSample(
                chunks,
                Math.max(utteranceStart + S(1.0), end - S(0.75)),
                end,
                Math.max(committed, end - OVERLAP)
            );
            utteranceStart = committed;
        }
    } finally {
        busy = false;
    }
}

self.onmessage = async e => {
    const m = e.data;
    if (!m || !m.kind) return;

    if (m.kind === 'INIT') {
        const nextVid = String(m.videoId || '');
        const nextEngine = normalizeAsrEngine(m.asrEngine || preferredEngine);
        const nextAiAudioLang = normalizeAiAudioLang(m.aiAudioLang || 'auto');
        let nextSpokenLang = String(m.spokenLang || '').trim().toLowerCase();
        if (!nextSpokenLang && activeVideoId === nextVid && requestedSpokenLang) {
            nextSpokenLang = requestedSpokenLang;
        }
        const nextTargetLang = String(m.targetLang || 'es');
        const engineChanged = nextEngine !== preferredEngine;
        const langChanged =
            nextAiAudioLang !== requestedAiAudioLang ||
            nextSpokenLang !== requestedSpokenLang ||
            nextTargetLang !== targetLang;
        const sameLoadedModel =
            !stopped &&
            !engineChanged &&
            (Boolean(model) || Boolean(parakeetModel) || Boolean(loading));
        const sameActiveVid =
            sameLoadedModel &&
            !langChanged &&
            Boolean(nextVid) &&
            activeVideoId === nextVid;

        preferredEngine = nextEngine;
        requestedAiAudioLang = nextAiAudioLang;
        activeVideoId = nextVid;
        targetLang = String(m.targetLang || 'es');
        requestedSpokenLang = nextSpokenLang;
        manualForce = Boolean(m.manualForce);
        stopped = false;
        if (!sameActiveVid && !sameLoadedModel) {
            hasEmittedReadyForVid = false;
            hasEmittedCaptionForVid = false;
        } else if (!sameActiveVid) {
            hasEmittedCaptionForVid = false;
        }
        const tok = ++sessionToken;
        pcmChain = pcmChain.then(async () => {
            if (stopped || sessionToken !== tok || activeVideoId !== nextVid) return;
            if (!sameActiveVid) {
                voter.reset();
                resetAudioState(true);
            }
            await initModel(requestedSpokenLang, preferredEngine, { silent: false });
            if (sameActiveVid && !stopped && sessionToken === tok && activeVideoId === nextVid && (model || parakeetModel)) {
                await maybeInfer(lastVideoTime, activeVideoId);
            }
        }).catch(err => {
            if (!stopped && activeVideoId === nextVid) {
                self.postMessage({ kind: 'error', videoId: nextVid, error: String(err?.message || err) });
            }
        });
        return;
    }

    if (m.kind === 'RESET') {
        const tok = sessionToken;
        pcmChain = pcmChain.then(() => {
            if (!stopped && sessionToken === tok && (!m.videoId || m.videoId === activeVideoId)) {
                resetAudioState(true);
            }
        });
        return;
    }

    if (m.kind === 'STOP') {
        if (!m.videoId || m.videoId === activeVideoId) {
            stopped = true;
            activeVideoId = '';
            hasEmittedReadyForVid = false;
            hasEmittedCaptionForVid = false;
            const tok = ++sessionToken;
            pcmChain = pcmChain.then(() => {
                if (sessionToken === tok) {
                    voter.reset();
                    resetAudioState(true);
                }
            });
        }
        return;
    }

    if (m.kind === 'TRANSCRIBE_SEGMENT') {
        const tok = sessionToken;
        pcmChain = pcmChain.then(async () => {
            if (!stopped && sessionToken === tok) {
                await transcribeAudioSegment(m);
            }
        }).catch(err => {
            if (!stopped && m.videoId === activeVideoId) {
                self.postMessage({ kind: 'error', videoId: m.videoId, error: String(err?.message || err) });
            }
        });
        return;
    }

    if (m.kind === 'PCM') {
        if (stopped || (!parakeetModel && !model) || !m.videoId || m.videoId !== activeVideoId) return;
        const pcm = m.pcm instanceof Float32Array ? m.pcm : new Float32Array(m.pcm || []);
        if (!pcm.length) return;
        const videoTime = Number(m.videoTime) || 0;
        const rms = Number(m.rms) || 0;
        const runVid = m.videoId;

        pcmChain = pcmChain.then(async () => {
            if (stopped || (!parakeetModel && !model) || runVid !== activeVideoId) return;
            lastVideoTime = videoTime;

            if (sileroSession) {
                const combined = new Float32Array(vadResidual.length + pcm.length);
                combined.set(vadResidual, 0);
                combined.set(pcm, vadResidual.length);
                let off = 0;

                while (off + 512 <= combined.length) {
                    if (stopped || runVid !== activeVideoId) return;
                    const frame512 = combined.subarray(off, off + 512);
                    off += 512;
                    const prob = await evalSileroFrame(frame512);
                    if (stopped || runVid !== activeVideoId) return;
                    const st = sileroVad.pushProb(prob);

                    const start = total;
                    const end = total + 512;
                    chunks.push({ start, end, pcm: new Float32Array(frame512) });
                    total = end;

                    if (st.isSpeech) {
                        if (utteranceStart === null) utteranceStart = Math.max(committed, start - PRE_ROLL);
                        if (st.isActiveVoice !== false) lastSpeechEnd = end;
                        if (st.speechConfirmed) utteranceConfirmedByVad = true;
                    } else if (st.justEnded && utteranceStart !== null && !utteranceConfirmedByVad) {
                        utteranceStart = null;
                        lastSpeechEnd = lastFinalEnd;
                    }
                }
                vadResidual = combined.slice(off);

                const keepFrom = Math.min(committed, utteranceStart ?? committed) - S(2);
                while (chunks.length && chunks[0].end < keepFrom) {
                    chunks.shift();
                }
                if (utteranceConfirmedByVad) {
                    await maybeInfer(videoTime, runVid);
                }
                return;
            }

            const start = total;
            const end = total + pcm.length;
            chunks.push({ start, end, pcm });
            total = end;

            const recently = lastSpeechEnd > 0 && end - lastSpeechEnd <= S(0.3);
            const vad = computeAdaptiveSpeechThreshold(noiseFloor, rms, recently);
            noiseFloor = vad.nextNoiseFloor;
            if (vad.isSpeech) {
                if (utteranceStart === null) utteranceStart = Math.max(committed, start - PRE_ROLL);
                lastSpeechEnd = end;
                utteranceConfirmedByVad = true;
            }

            const keepFrom = Math.min(committed, utteranceStart ?? committed) - S(2);
            while (chunks.length && chunks[0].end < keepFrom) {
                chunks.shift();
            }
            await maybeInfer(videoTime, runVid);
        }).catch(err => {
            if (!stopped && runVid === activeVideoId) {
                self.postMessage({ kind: 'error', videoId: runVid, error: String(err?.message || err) });
            }
        });
    }
};
