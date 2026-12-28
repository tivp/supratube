import { DEFAULT_SETTINGS } from './config.js';

export function getVideoId(url) {
    const raw = String(url || (typeof location !== 'undefined' ? location.href : ''));
    return (
        raw.match(/[?&]v=([^&#]{11})/)?.[1] ||
        raw.match(/\/(?:shorts|embed)\/([^?&#/]{11})/)?.[1] ||
        raw.match(/youtu\.be\/([^?&#/]{11})/)?.[1] ||
        null
    );
}

export function isShortsUrl(hrefOrPath = '') {
    const raw = String(hrefOrPath || (typeof location !== 'undefined' ? location.pathname : ''));
    return /(?:^|\/)shorts(?:\/|$|\?)/.test(raw);
}

export function selectActivePlayer(doc, hrefOrPath = '', expectedVideoId = '') {
    if (!doc) return null;
    const onShorts = isShortsUrl(hrefOrPath);
    const isHiddenNode = el => {
        const hiddenAttr = el?.getAttribute?.('hidden');
        return Boolean(
            el?.hidden ||
            (hiddenAttr !== null && hiddenAttr !== undefined) ||
            el?.closest?.('[hidden], ytd-browse[hidden], ytd-watch-flexy[hidden]')
        );
    };
    const isInlinePreview = el => Boolean(
        el?.id === 'inline-preview-player' ||
        el?.closest?.('#inline-preview-player, ytd-video-preview')
    );
    const candidates = onShorts
        ? [
              doc.querySelector?.('ytd-reel-video-renderer[is-active] #shorts-player'),
              doc.getElementById?.('shorts-player'),
              doc.querySelector?.('ytd-shorts #shorts-player'),
              doc.querySelector?.('ytd-reel-video-renderer[is-active] .html5-video-player'),
              doc.querySelector?.('ytd-shorts .html5-video-player'),
              doc.getElementById?.('movie_player'),
              doc.querySelector?.('.html5-video-player')
          ]
        : [
              doc.querySelector?.('ytd-watch-flexy:not([hidden]) #movie_player'),
              doc.getElementById?.('movie_player'),
              doc.getElementById?.('shorts-player'),
              doc.querySelector?.('.html5-video-player')
          ];

    let unique = candidates.filter((p, i) => p && p.isConnected !== false && candidates.indexOf(p) === i);
    const nonPreview = unique.filter(p => !isInlinePreview(p));
    if (nonPreview.length) {
        unique = nonPreview;
    }
    const visible = unique.filter(p => !isHiddenNode(p));
    if (visible.length) {
        unique = visible;
    }
    if (onShorts) {
        const nonWatchPlayers = unique.filter(p => p.id !== 'movie_player');
        if (nonWatchPlayers.length) {
            unique = nonWatchPlayers;
        }
    }
    if (expectedVideoId) {
        const matched = unique.find(p => p.getVideoData?.()?.video_id === expectedVideoId);
        if (matched) return matched;
    }
    if (onShorts) {
        const shortsPreferred = unique.find(p => p.id === 'shorts-player' || p.getVideoData?.()?.video_id);
        if (shortsPreferred) return shortsPreferred;
    }
    return unique[0] || null;
}

const UNDETERMINED_LANG_CODES = new Set(['und', 'zxx', 'mul', 'mis', 'default', 'root', 'unknown']);

export function isUndeterminedLang(code) {
    const clean = String(code || '').trim().toLowerCase().replace(/_/g, '-');
    if (!clean) return true;
    const base = clean.split('-')[0];
    return !base || UNDETERMINED_LANG_CODES.has(base);
}

export function normalizeBaseLang(code) {
    const clean = String(code || '').trim().toLowerCase().replace(/_/g, '-');
    if (!clean) return '';
    return clean.split('-')[0];
}

function decodeBase64Latin1(b64Url) {
    const norm = String(b64Url || '').replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (norm.length % 4)) % 4;
    const padded = norm + '='.repeat(padLen);
    if (typeof atob === 'function') {
        try {
            return atob(padded);
        } catch {
            return '';
        }
    }
    if (typeof Buffer !== 'undefined') {
        try {
            return Buffer.from(padded, 'base64').toString('latin1');
        } catch {
            return '';
        }
    }
    return '';
}

function parseProtoAudioPayload(trackId) {
    const raw = String(trackId || '').trim();
    const semiIdx = raw.indexOf(';');
    if (semiIdx === -1) return '';
    return decodeBase64Latin1(raw.slice(semiIdx + 1));
}

export function isDubbedAutoAudioTrackId(trackId) {
    const decoded = parseProtoAudioPayload(trackId);
    return decoded.includes('dubbed-auto');
}

export function extractLangFromAudioTrackId(trackId) {
    const raw = String(trackId || '').trim();
    if (!raw) return '';
    if (raw.includes(';')) {
        const decoded = parseProtoAudioPayload(raw);
        if (!decoded) return '';
        const match = decoded.match(/lang[\x01-\x20]{1,2}([a-zA-Z]{2,3}(?:[-_][a-zA-Z0-9]{2,8})*)/);
        if (!match) return '';
        const base = normalizeBaseLang(match[1]);
        return isUndeterminedLang(base) ? '' : base;
    }
    const beforeDot = raw.split('.')[0].replace(/_/g, '-');
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(beforeDot)) return '';
    const base = normalizeBaseLang(beforeDot);
    return isUndeterminedLang(base) ? '' : base;
}

export function readCookie(cookieStr, name) {
    const src = String(cookieStr || '');
    const escaped = String(name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = src.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
    if (!m) return '';
    try {
        return decodeURIComponent(m[1]);
    } catch {
        return m[1];
    }
}

export function buildCookieString(name, value, maxAgeSec, domain) {
    const parts = [
        `${name}=${encodeURIComponent(String(value ?? ''))}`,
        'Path=/',
        `Max-Age=${Number(maxAgeSec) || 604800}`,
        'SameSite=Lax'
    ];
    if (domain) parts.push(`Domain=${domain}`);
    return parts.join('; ');
}

const TRUSTED_YT_DOMAINS = Object.freeze(['googlevideo.com', 'youtube.com', 'ytimg.com']);
const TIMEDTEXT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);

export function isTrustedYouTubeHost(hostname) {
    const host = String(hostname || '').trim().toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
        return false;
    }
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) return false;
    const last = host.split('.').pop() || '';
    if (!/[a-z-]/.test(last) || last.startsWith('0x')) return false;
    return TRUSTED_YT_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`));
}

export function sanitizeTimedTextUrl(rawUrl, fmt = '') {
    const raw = String(rawUrl || '').trim();
    if (!raw) return null;
    try {
        const parsed = new URL(raw.startsWith('/') ? `https://www.youtube.com${raw}` : raw);
        if (parsed.protocol !== 'https:') return null;
        if (!TIMEDTEXT_HOSTS.has(parsed.hostname.toLowerCase())) return null;
        if (parsed.pathname !== '/api/timedtext') return null;
        if (fmt) parsed.searchParams.set('fmt', String(fmt));
        return parsed.toString();
    } catch {
        return null;
    }
}

export async function mapLimited(items, limit, worker) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return [];
    const cap = Math.max(1, Math.min(list.length, Number(limit) || 1));
    const results = new Array(list.length);
    let next = 0;
    const runWorker = async () => {
        while (next < list.length) {
            const idx = next++;
            results[idx] = await worker(list[idx], idx);
        }
    };
    const runners = [];
    for (let i = 0; i < cap; i++) runners.push(runWorker());
    await Promise.all(runners);
    return results;
}

export function gmRequest(url, opts = {}) {
    const method = opts.method || 'GET';
    const timeout = Number(opts.timeout) || 10000;
    const headers = opts.headers || { Accept: 'application/json' };
    const payloadBody = opts.body ?? opts.data;
    const responseType = opts.responseType || 'text';
    const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : 0;
    const exceedsBytes = size => maxBytes > 0 && size > maxBytes;
    if (typeof GM_xmlhttpRequest === 'function') {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method,
                url,
                headers,
                data: payloadBody,
                timeout,
                anonymous: Boolean(opts.anonymous),
                responseType,
                onload(res) {
                    const text = res.responseText || '';
                    const base64 = res.responseBase64 || '';
                    const byteSize = responseType === 'base64'
                        ? Math.floor((base64.length * 3) / 4)
                        : text.length;
                    if (exceedsBytes(byteSize)) {
                        reject(new Error('Response exceeds maxBytes limit'));
                        return;
                    }
                    resolve({
                        status: res.status,
                        text,
                        base64
                    });
                },
                onerror(err) {
                    reject(new Error(err?.error || 'GM_xmlhttpRequest error'));
                },
                ontimeout() {
                    reject(new Error('GM_xmlhttpRequest timeout'));
                }
            });
        });
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
    return fetch(url, {
        method,
        headers,
        body: (method === 'GET' || method === 'HEAD') ? undefined : payloadBody,
        credentials: opts.anonymous ? 'omit' : 'include',
        signal: ctrl?.signal
    })
        .then(async r => {
            const declaredLen = Number(r.headers?.get?.('content-length') || 0);
            if (exceedsBytes(declaredLen)) {
                throw new Error('Response exceeds maxBytes limit');
            }
            if (responseType === 'base64') {
                const ab = await r.arrayBuffer();
                if (exceedsBytes(ab.byteLength)) {
                    throw new Error('Response exceeds maxBytes limit');
                }
                const u8 = new Uint8Array(ab);
                let bin = '';
                for (let i = 0; i < u8.length; i += 8192) {
                    bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
                }
                return { status: r.status, text: '', base64: btoa(bin) };
            }
            const text = await r.text();
            if (exceedsBytes(text.length)) {
                throw new Error('Response exceeds maxBytes limit');
            }
            return { status: r.status, text, base64: '' };
        })
        .finally(() => {
            if (timer) clearTimeout(timer);
        });
}

export function readBridgeSettings(doc = typeof document !== 'undefined' ? document : null) {
    try {
        const raw = doc?.documentElement?.dataset?.supratubeSettings;
        if (raw) {
            return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
        }
    } catch {
        // Fallback to defaults if dataset JSON is malformed.
    }
    return { ...DEFAULT_SETTINGS };
}

export function subscribeSettings(win, doc, onChange) {
    if (!win || typeof win.addEventListener !== 'function') return () => {};
    const handler = ev => {
        const next = ev?.detail && typeof ev.detail === 'object'
            ? { ...DEFAULT_SETTINGS, ...ev.detail }
            : readBridgeSettings(doc);
        onChange(next);
    };
    win.addEventListener('supratube-settings-updated', handler);
    return () => win.removeEventListener('supratube-settings-updated', handler);
}
