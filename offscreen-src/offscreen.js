const MAX_WORKERS = 2;
const workers = [];
const workerInitSig = [];
const pendingSegsByWorker = [];
let rrIndex = 0;
let lastInitPayload = null;
let currentInitSig = '';
let currentModelKey = '';
const warmedModelKeys = new Set();
let desiredWorkerCount = 2;
let activeTabId = null;

function flushSecondaryWorkers() {
    if (!lastInitPayload) return;
    const limit = Math.min(workers.length, Math.max(desiredWorkerCount, workers.length));
    for (let i = 1; i < limit; i++) {
        if (workerInitSig[i] !== currentInitSig) {
            workers[i].postMessage(lastInitPayload);
            workerInitSig[i] = currentInitSig;
        }
        const pending = pendingSegsByWorker[i];
        if (Array.isArray(pending) && pending.length) {
            while (pending.length) {
                workers[i].postMessage(pending.shift());
            }
        }
    }
}

function ensureWorkers(count = 2) {
    const target = Math.max(1, Math.min(MAX_WORKERS, Number(count) || 2));
    while (workers.length < target) {
        const idx = workers.length;
        const w = new Worker(chrome.runtime.getURL('worker.bundle.js'), { type: 'module' });
        workerInitSig[idx] = '';
        pendingSegsByWorker[idx] = [];
        w.onmessage = e => {
            const data = e.data && typeof e.data === 'object' ? { ...e.data, workerIndex: idx } : e.data;
            if (idx === 0 && (data?.kind === 'ready' || data?.kind === 'srt_segment')) {
                if (currentModelKey) warmedModelKeys.add(currentModelKey);
                flushSecondaryWorkers();
            }
            if (idx > 0 && (data?.kind === 'progress' || data?.kind === 'ready' || data?.kind === 'waiting_play')) {
                return;
            }
            chrome.runtime.sendMessage({ type: 'SUPRATUBE_WHISPER_EVENT', tabId: activeTabId, payload: data }).catch(() => {});
        };
        w.onerror = e => {
            chrome.runtime.sendMessage({
                type: 'SUPRATUBE_WHISPER_EVENT',
                tabId: activeTabId,
                payload: { kind: 'error', workerIndex: idx, error: e.message || 'Worker error' }
            }).catch(() => {});
        };
        workers.push(w);
    }
    return workers;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.target !== 'offscreen') return false;
    if (msg.type === 'INIT') {
        if (Number.isInteger(msg.tabId)) {
            activeTabId = msg.tabId;
        }
        const nextWorkerCount = Math.max(1, Math.min(MAX_WORKERS, Number(msg.workerCount) || 2));
        const nextInitPayload = {
            kind: 'INIT',
            videoId: msg.videoId || '',
            targetLang: msg.targetLang || 'es',
            spokenLang: msg.spokenLang || '',
            asrEngine: msg.asrEngine || 'turbo',
            aiAudioLang: msg.aiAudioLang || 'auto',
            manualForce: Boolean(msg.manualForce)
        };
        const nextInitSig = JSON.stringify(nextInitPayload);
        const nextModelKey = `${nextInitPayload.asrEngine}:${nextInitPayload.spokenLang || nextInitPayload.aiAudioLang}`;
        const sameVideoUpgrade = Boolean(
            lastInitPayload &&
            nextInitPayload.videoId &&
            lastInitPayload.videoId === nextInitPayload.videoId &&
            currentInitSig === nextInitSig &&
            currentModelKey === nextModelKey &&
            nextWorkerCount > desiredWorkerCount
        );

        desiredWorkerCount = nextWorkerCount;
        lastInitPayload = nextInitPayload;
        currentInitSig = nextInitSig;
        currentModelKey = nextModelKey;
        const pool = ensureWorkers(desiredWorkerCount);

        if (sameVideoUpgrade) {
            if (warmedModelKeys.has(currentModelKey)) {
                for (let i = 1; i < desiredWorkerCount && i < pool.length; i++) {
                    if (workerInitSig[i] !== currentInitSig) {
                        pool[i].postMessage(lastInitPayload);
                        workerInitSig[i] = currentInitSig;
                    }
                }
            }
            sendResponse({ ok: true });
            return true;
        }

        for (let i = 0; i < pendingSegsByWorker.length; i++) {
            pendingSegsByWorker[i] = [];
        }
        pool[0].postMessage(lastInitPayload);
        workerInitSig[0] = currentInitSig;

        if (warmedModelKeys.has(currentModelKey)) {
            for (let i = 1; i < desiredWorkerCount && i < pool.length; i++) {
                pool[i].postMessage(lastInitPayload);
                workerInitSig[i] = currentInitSig;
            }
        }
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'RESET') {
        for (let i = 0; i < pendingSegsByWorker.length; i++) pendingSegsByWorker[i] = [];
        for (const w of workers) w.postMessage({ kind: 'RESET', videoId: msg.videoId || '' });
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'STOP') {
        for (let i = 0; i < pendingSegsByWorker.length; i++) pendingSegsByWorker[i] = [];
        for (const w of workers) w.postMessage({ kind: 'STOP', videoId: msg.videoId || '' });
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'TRANSCRIBE_SEGMENT') {
        const idx = Number.isInteger(msg.workerIndex) && msg.workerIndex >= 0
            ? Math.min(MAX_WORKERS - 1, msg.workerIndex)
            : (rrIndex++ % Math.max(1, desiredWorkerCount));
        const pool = ensureWorkers(idx + 1);
        const segMsg = {
            kind: 'TRANSCRIBE_SEGMENT',
            videoId: msg.videoId || '',
            segId: msg.segId || '',
            startSec: Number(msg.startSec) || 0,
            endSec: Number(msg.endSec) || 0,
            validStartSec: msg.validStartSec,
            validEndSec: msg.validEndSec,
            fastFirst: Boolean(msg.fastFirst),
            streamPartials: Boolean(msg.streamPartials),
            pcm16B64: msg.pcm16B64 || ''
        };
        if (idx === 0 || workerInitSig[idx] === currentInitSig) {
            pool[idx].postMessage(segMsg);
        } else if (lastInitPayload && warmedModelKeys.has(currentModelKey)) {
            pool[idx].postMessage(lastInitPayload);
            workerInitSig[idx] = currentInitSig;
            pool[idx].postMessage(segMsg);
        } else {
            if (!Array.isArray(pendingSegsByWorker[idx])) pendingSegsByWorker[idx] = [];
            pendingSegsByWorker[idx].push(segMsg);
        }
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'PCM') {
        const pool = ensureWorkers(Math.max(2, desiredWorkerCount));
        const f32 = new Float32Array(msg.samples || []);
        pool[0].postMessage(
            { kind: 'PCM', videoId: msg.videoId || '', pcm: f32, videoTime: msg.videoTime || 0, rms: msg.rms || 0 },
            [f32.buffer]
        );
        return false;
    }
    return false;
});
