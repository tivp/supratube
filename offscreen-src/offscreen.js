const MAX_WORKERS = 2;
const workers = [];
let rrIndex = 0;

function ensureWorkers() {
    while (workers.length < MAX_WORKERS) {
        const idx = workers.length;
        const w = new Worker(chrome.runtime.getURL('worker.bundle.js'), { type: 'module' });
        w.onmessage = e => {
            const data = e.data && typeof e.data === 'object' ? { ...e.data, workerIndex: idx } : e.data;
            if (idx > 0 && (data?.kind === 'progress' || data?.kind === 'ready' || data?.kind === 'waiting_play')) {
                return;
            }
            chrome.runtime.sendMessage({ type: 'SUPRATUBE_WHISPER_EVENT', payload: data }).catch(() => {});
        };
        w.onerror = e => {
            chrome.runtime.sendMessage({
                type: 'SUPRATUBE_WHISPER_EVENT',
                payload: { kind: 'error', workerIndex: idx, error: e.message || 'Worker error' }
            }).catch(() => {});
        };
        workers.push(w);
    }
    return workers;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.target !== 'offscreen') return false;
    const pool = ensureWorkers();
    if (msg.type === 'INIT') {
        const initPayload = {
            kind: 'INIT',
            videoId: msg.videoId || '',
            targetLang: msg.targetLang || 'es',
            spokenLang: msg.spokenLang || '',
            asrEngine: msg.asrEngine || 'sherpa',
            aiAudioLang: msg.aiAudioLang || 'auto',
            manualForce: Boolean(msg.manualForce)
        };
        for (const w of pool) w.postMessage(initPayload);
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'RESET') {
        for (const w of pool) w.postMessage({ kind: 'RESET', videoId: msg.videoId || '' });
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'STOP') {
        for (const w of pool) w.postMessage({ kind: 'STOP', videoId: msg.videoId || '' });
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'TRANSCRIBE_SEGMENT') {
        const idx = Number.isInteger(msg.workerIndex) && msg.workerIndex >= 0 && msg.workerIndex < pool.length
            ? msg.workerIndex
            : (rrIndex++ % pool.length);
        pool[idx].postMessage({
            kind: 'TRANSCRIBE_SEGMENT',
            videoId: msg.videoId || '',
            segId: msg.segId || '',
            startSec: Number(msg.startSec) || 0,
            endSec: Number(msg.endSec) || 0,
            validStartSec: msg.validStartSec,
            validEndSec: msg.validEndSec,
            pcm16B64: msg.pcm16B64 || ''
        });
        sendResponse({ ok: true });
        return true;
    }
    if (msg.type === 'PCM') {
        const f32 = new Float32Array(msg.samples || []);
        pool[0].postMessage(
            { kind: 'PCM', videoId: msg.videoId || '', pcm: f32, videoTime: msg.videoTime || 0, rms: msg.rms || 0 },
            [f32.buffer]
        );
        return false;
    }
    return false;
});
