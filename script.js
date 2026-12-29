(() => {
'use strict';
if (window.__supratubeEjecutado && !window.__supratubeForceReinit) return;
if (typeof window.__supratubeTeardown === 'function') {
    try { window.__supratubeTeardown(); } catch {}
}
window.__supratubeForceReinit = false;
window.__supratubeEjecutado = true;

// --- config.js ---
const CFG = Object.freeze({
    version: '1.0.82',
    sbApi: 'https://sponsor.ajay.app/api/skipSegments',
    sbCacheTTL: 5 * 60 * 1000,
    dearrowBrandingApi: 'https://sponsor.ajay.app/api/branding',
    dearrowThumbApi: 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail',
    dearrowCacheTTL: 30 * 60 * 1000,
    geoRefreshMs: 24 * 60 * 60 * 1000,
    geoCookieMaxAgeSec: 7 * 24 * 60 * 60,
    targetHeight: 1080
});

const ORDEN_MODULOS = Object.freeze([
    'config.js',
    'utils.js',
    'adblock.js',
    'sponsorblock.js',
    'quality.js',
    'geo-lang.js',
    'subtitles.js',
    'ai-summary.js',
    'transcript-download.js',
    'shorts-boost.js',
    'main.js'
]);

const DEFAULT_SETTINGS = Object.freeze({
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
});

/*
 * INSTRUCCIÓN PARA IA (MENSAJES DE ACTUALIZACIÓN):
 * Siempre escribe `UPDATE_NOTES` y los mensajes de commit en español simple neutro,
 * sin hiperlalia ni tecnicismos, máximo 200 caracteres en total y en formato de viñetas.
 * Ejemplo:
 * - Mejoras en la interfaz del popup
 * - Se implementó en los tres puntitos "Ver miniatura HD"
 */
const UPDATE_NOTES = Object.freeze([
    'Corrige el salto automático cada 3 segundos en listas de reproducción',
    'Evita que las consultas internas reinicien el reproductor al cambiar de pista'
]);

const ASR_BENCH_SCORES = Object.freeze({
    turbo: Object.freeze({ nota: '6,16/10', es: 79.3, en: 81.3, ru: 75.3, zh: 40.0, ja: 19.9 }),
    'large-v3': Object.freeze({ nota: '5,91/10', es: 76.2, en: 81.6, ru: 72.4, zh: 42.3, ja: 21.4 }),
    medium: Object.freeze({ nota: '5,91/10', es: 76.4, en: 76.4, ru: 67.3, zh: 42.2, ja: 21.5 }),
    'large-v2': Object.freeze({ nota: '5,78/10', es: 75.3, en: 75.7, ru: 70.5, zh: 42.1, ja: 20.9 }),
    small: Object.freeze({ nota: '5,68/10', es: 69.0, en: 74.4, ru: 64.8, zh: 37.8, ja: 20.5 }),
    base: Object.freeze({ nota: '4,92/10', es: 56.1, en: 66.8, ru: 49.7, zh: 32.9, ja: 17.8 }),
    tiny: Object.freeze({ nota: '4,29/10', es: 48.9, en: 60.5, ru: 36.4, zh: 29.7, ja: 11.9 }),
    parakeet: Object.freeze({ nota: '3,86/10', es: 77.5, en: 71.1, ru: 20.5, zh: 0.0, ja: 0.0 })
});

function pickBestAsrEngineForLang(nativeLang) {
    const clean = String(nativeLang || '').trim().toLowerCase();
    const base = (clean === 'zh' || clean === 'ja' || clean === 'es' || clean === 'en' || clean === 'ru')
        ? clean
        : (clean.startsWith('zh') ? 'zh' : clean.split('-')[0]);
    if (base !== 'es' && base !== 'en' && base !== 'ru' && base !== 'zh' && base !== 'ja') {
        return 'turbo';
    }
    let bestEngine = 'turbo';
    let bestScore = -1;
    for (const [engine, scores] of Object.entries(ASR_BENCH_SCORES)) {
        const s = Number(scores?.[base] ?? -1);
        if (s > bestScore) {
            bestScore = s;
            bestEngine = engine;
        }
    }
    return bestEngine;
}

const GEO_COOKIE_NAME = 'supratube_geo_lang';
const CC_AUTO_STORAGE_KEY = 'supratube_cc_auto';

const SPONSOR_CATEGORIES = Object.freeze([
    'sponsor',
    'selfpromo',
    'interaction',
    'intro',
    'outro',
    'preview',
    'music_offtopic',
    'filler',
    'exclusive_access'
]);

const SPONSOR_ACTION_TYPES = Object.freeze(['skip', 'mute']);

const SPONSOR_COLORS = Object.freeze({
    sponsor: '#00d400',
    selfpromo: '#22c55e',
    exclusive_access: '#16a34a',
    interaction: '#15803d',
    intro: '#4ade80',
    outro: '#22c55e',
    preview: '#4ade80',
    music_offtopic: '#16a34a',
    filler: '#22c55e'
});

const SKIP_SELECTORS = Object.freeze([
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    'button[class*="skip-ad"]',
    '[id*="skip-button"] button'
]);

const ENFORCEMENT_SELS = Object.freeze([
    'ytd-enforcement-message-view-model',
    '.ytd-enforcement-message-view-model',
    'yt-playability-error-supported-renderers',
    '[id="enforcement-message"]',
    'yt-player-error-message-renderer'
]);

const ENFORCEMENT_OBJ_KEYS = Object.freeze([
    'enforcementMessageViewModel',
    'bkaEnforcementMessageViewModel',
    'adBlockMessageViewModel',
    'enforcementMessage',
    'adBlockerOverlay',
    'adBlockDetected'
]);

const AD_PRUNE_KEYS = Object.freeze([
    'adPlacements',
    'playerAds',
    'adSlots',
    'adBreakHeartbeatParams',
    'adServingData',
    'adParams',
    'adSafetyReason',
    'adsState',
    'playerAdParams',
    'adBreakRenderer',
    'adBreakServiceRenderer'
]);

const AD_RENDERER_KEYS = Object.freeze([
    'adSlotRenderer',
    'displayAdRenderer',
    'promotedSparklesWebRenderer',
    'promotedSparklesTextSearchRenderer',
    'compactPromotedItemRenderer',
    'promotedVideoRenderer',
    'searchPyvRenderer',
    'adsEngagementPanelRenderer',
    'inFeedAdLayoutRenderer',
    'bannerPromoRenderer',
    'statementBannerRenderer',
    'brandVideoShelfRenderer',
    'brandVideoSingletonRenderer'
]);

const COUNTRY_TO_LANG = Object.freeze({
    AR: 'es', BO: 'es', CL: 'es', CO: 'es', CR: 'es', CU: 'es', DO: 'es',
    EC: 'es', ES: 'es', GQ: 'es', GT: 'es', HN: 'es', MX: 'es', NI: 'es',
    PA: 'es', PE: 'es', PR: 'es', PY: 'es', SV: 'es', UY: 'es', VE: 'es',
    BR: 'pt', PT: 'pt', AO: 'pt', MZ: 'pt', CV: 'pt',
    US: 'en', GB: 'en', CA: 'en', AU: 'en', NZ: 'en', IE: 'en', ZA: 'en', IN: 'en', SG: 'en', PH: 'en',
    FR: 'fr', BE: 'fr', CH: 'fr', LU: 'fr', MC: 'fr',
    DE: 'de', AT: 'de',
    IT: 'it', SM: 'it',
    NL: 'nl',
    PL: 'pl',
    RU: 'ru', BY: 'ru', KZ: 'ru',
    UA: 'uk',
    JP: 'ja',
    KR: 'ko',
    CN: 'zh', TW: 'zh', HK: 'zh', MO: 'zh',
    TR: 'tr',
    SA: 'ar', AE: 'ar', EG: 'ar', MA: 'ar', DZ: 'ar', TN: 'ar', IQ: 'ar', JO: 'ar',
    ID: 'id',
    TH: 'th',
    VN: 'vi',
    SE: 'sv', NO: 'no', DK: 'da', FI: 'fi', CZ: 'cs', GR: 'el', RO: 'ro', HU: 'hu', IL: 'he'
});

// --- utils.js ---
function getVideoId(url) {
    const raw = String(url || (typeof location !== 'undefined' ? location.href : ''));
    return (
        raw.match(/[?&]v=([^&#]{11})/)?.[1] ||
        raw.match(/\/(?:shorts|embed)\/([^?&#/]{11})/)?.[1] ||
        raw.match(/youtu\.be\/([^?&#/]{11})/)?.[1] ||
        null
    );
}

function isShortsUrl(hrefOrPath = '') {
    const raw = String(hrefOrPath || (typeof location !== 'undefined' ? location.pathname : ''));
    return /(?:^|\/)shorts(?:\/|$|\?)/.test(raw);
}

function selectActivePlayer(doc, hrefOrPath = '', expectedVideoId = '') {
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

function isUndeterminedLang(code) {
    const clean = String(code || '').trim().toLowerCase().replace(/_/g, '-');
    if (!clean) return true;
    const base = clean.split('-')[0];
    return !base || UNDETERMINED_LANG_CODES.has(base);
}

function normalizeBaseLang(code) {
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

function isDubbedAutoAudioTrackId(trackId) {
    const decoded = parseProtoAudioPayload(trackId);
    return decoded.includes('dubbed-auto');
}

function extractLangFromAudioTrackId(trackId) {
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

function readCookie(cookieStr, name) {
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

function buildCookieString(name, value, maxAgeSec, domain) {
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

function isTrustedYouTubeHost(hostname) {
    const host = String(hostname || '').trim().toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
        return false;
    }
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) return false;
    const last = host.split('.').pop() || '';
    if (!/[a-z-]/.test(last) || last.startsWith('0x')) return false;
    return TRUSTED_YT_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`));
}

function sanitizeTimedTextUrl(rawUrl, fmt = '') {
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

async function mapLimited(items, limit, worker) {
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

function gmRequest(url, opts = {}) {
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

function readBridgeSettings(doc = typeof document !== 'undefined' ? document : null) {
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

function subscribeSettings(win, doc, onChange) {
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

// --- adblock.js ---
const API_PRUNE_RE = /\/youtubei\/v1\/(player|next|get_watch|reel\/reel_item_watch|reel\/reel_watch_sequence)/;
const API_FAST_SKIP_RE = /\/youtubei\/v1\/(reel\/reel_item_watch|reel\/reel_watch_sequence|next)/;
const AD_PAYLOAD_FAST_RE = /adPlacements|playerAds|adSlots|adBreakHeartbeatParams|adSlotRenderer|displayAdRenderer|promotedSparkles|inFeedAdLayout|actionCompanionAdRenderer|videoMastheadAdV3Renderer|promotedVideoRenderer|searchPyvRenderer|bannerPromoRenderer|mealbarPromoRenderer|statementBannerRenderer|brandVideoSingletonRenderer|enforcementMessageViewModel|upsellDialogRenderer|adClientParams|openPopupAction|showDialogCommand|modalWithTitleAndButtonRenderer|enforcement|interstitial|youThereRenderer/;
const ANTI_ADBLOCK_TEXT_RE = /bloqueador(?:es)?\s+de\s+anuncios|infringen\s+las\s+condiciones|cu[aá]l\s+de\s+estas\s+extensiones\s+tiene|no\s+ejecutar\s+en\s+p[aá]ginas\s+de\s+este\s+sitio|permitir\s+anuncios\s+de\s+youtube|reproductor\s+de\s+video\s+se\s+bloquear[aá]|el\s+v[ií]deo\s+se\s+interrumpe|v[ií]deo\s+se\s+interrumpe|ad\s*blocker|which\s+of\s+these\s+extensions\s+do\s+you\s+have|allow\s+youtube\s+ads|violates?\s+youtube'?s\s+terms|video\s+player\s+will\s+be\s+blocked|experiencing\s+interruptions|ublock\s+origin[\s\S]{0,80}adblock|adblock\s+plus[\s\S]{0,80}ublock|блокировщик|广告拦截|help\.youtube\.com\/answer\/14746816|support\.google\.com\/youtube\/answer\/3037019|hubo\s+un\s+problema[\s\S]{0,40}vuelve\s+a\s+intentarlo|something\s+went\s+wrong[\s\S]{0,40}try\s+again\s+later|answer\/3037019/i;
const YOU_THERE_TEXT_RE = /sigues\s+ah[ií]|seguir\s+viendo|continue\s+watching|video\s+paused|v[ií]deo\s+en\s+pausa|still\s+watching|are\s+you\s+still\s+there|вы\s+ещ[её]\s+здесь|还在观看|視聴を続けますか/i;
const SOFT_BLOCK_ERROR_RE = /hubo\s+un\s+problema[\s\S]{0,40}vuelve\s+a\s+intentarlo|something\s+went\s+wrong[\s\S]{0,40}try\s+again\s+later|answer\/3037019/i;
const EXCLUDED_PLAYABILITY_STATUSES = new Set([
    'LOGIN_REQUIRED',
    'CONTENT_CHECK_REQUIRED',
    'AGE_CHECK_REQUIRED',
    'AGE_VERIFICATION_REQUIRED'
]);
const ROT_STATES = Object.freeze(['param_first', 'oaeb', 'param_second', 'pyv', 'client_screen', 'ad_type', 'none']);
const ROT_PARAMS = new Set(['eAFgAQ', 'oAEBogYBLg', '8AUB']);
const FINAL_RELOAD_COOLDOWN_MS = 2600;
const NATIVE_JSON_PARSE = typeof JSON?.parse === 'function' ? JSON.parse.bind(JSON) : null;
const NATIVE_JSON_STRINGIFY = typeof JSON?.stringify === 'function' ? JSON.stringify.bind(JSON) : null;

let _origVisibilityDesc = null;
function captureVisibilityDesc(win) {
    if (_origVisibilityDesc !== null) return _origVisibilityDesc;
    try {
        const docProto = win?.Document?.prototype || (typeof Document !== 'undefined' ? Document.prototype : null);
        _origVisibilityDesc = (docProto && Object.getOwnPropertyDescriptor(docProto, 'visibilityState')) || undefined;
    } catch {
        _origVisibilityDesc = undefined;
    }
    return _origVisibilityDesc;
}

function patchVisibilityVisible(win) {
    try {
        const doc = win?.document;
        if (!doc) return;
        captureVisibilityDesc(win);
        Object.defineProperty(doc, 'visibilityState', {
            get: () => 'visible',
            configurable: true
        });
    } catch {}
}

function restoreVisibility(win) {
    try {
        const doc = win?.document;
        const desc = captureVisibilityDesc(win);
        if (doc && desc) {
            Object.defineProperty(doc, 'visibilityState', desc);
        }
    } catch {}
}

function resolveAdBlockEnabled(settings) {
    if (settings && typeof settings === 'object') {
        if (settings.enabled === false) return false;
        if ('adSkip' in settings) return settings.adSkip !== false;
        if ('antiAdblock' in settings) return settings.antiAdblock !== false;
    }
    return true;
}

function getAntiAdblockRotator(win = typeof window !== 'undefined' ? window : null) {
    if (!win) {
        return {
            state: 'param_first',
            stickyState: '',
            lastVideoId: '',
            lastAdvanceAt: 0,
            lastReloadAt: 0,
            reloadCountForVid: 0,
            stallDetected: false,
            zeroBufVid: '',
            zeroBufSince: 0,
            finalReloadedVids: new Set(),
            confirmKey: '',
            confirmCount: 0,
            trackVideo() {},
            advanceState() { return 'none'; },
            markPlayable() {},
            restoreVisibility() {},
            disable() {}
        };
    }
    if (!win.__supratubeAntiAdblockRot) {
        const rot = {
            state: 'param_first',
            stickyState: '',
            lastVideoId: '',
            lastAdvanceAt: 0,
            lastReloadAt: 0,
            reloadCountForVid: 0,
            stallDetected: false,
            zeroBufVid: '',
            zeroBufSince: 0,
            finalReloadedVids: new Set(),
            confirmKey: '',
            confirmCount: 0,
            trackVideo(vid) {
                const clean = String(vid || '').trim();
                if (!clean || clean === rot.lastVideoId) return;
                rot.lastVideoId = clean;
                rot.reloadCountForVid = 0;
                rot.lastAdvanceAt = 0;
                rot.lastReloadAt = 0;
                rot.stallDetected = false;
                rot.zeroBufVid = '';
                rot.zeroBufSince = 0;
                rot.confirmKey = '';
                rot.confirmCount = 0;
                rot.state = rot.stickyState || 'param_first';
            },
            advanceState(now = Date.now()) {
                if (!rot.state || !ROT_STATES.includes(rot.state)) rot.state = 'param_first';
                if (rot.state === 'none') return rot.state;
                if (now - rot.lastAdvanceAt < 1400) return rot.state;
                rot.lastAdvanceAt = now;
                const prev = rot.state;
                const idx = ROT_STATES.indexOf(rot.state);
                const nextIdx = idx < 0 ? 0 : Math.min(ROT_STATES.length - 1, idx + 1);
                rot.state = ROT_STATES[nextIdx];
                if (rot.stickyState === prev) rot.stickyState = '';
                if (rot.state === 'none') restoreVisibility(win);
                return rot.state;
            },
            markPlayable(vid = '') {
                if (vid && rot.lastVideoId && vid !== rot.lastVideoId) return;
                rot.stallDetected = false;
                rot.zeroBufVid = '';
                rot.zeroBufSince = 0;
                if (rot.state && rot.state !== 'none' && rot.state !== 'ad_type') {
                    rot.stickyState = rot.state;
                }
            },
            restoreVisibility() {
                restoreVisibility(win);
            },
            disable() {
                rot.state = 'none';
                rot.stallDetected = false;
                restoreVisibility(win);
            }
        };
        win.__supratubeAntiAdblockRot = rot;
    } else {
        const rot = win.__supratubeAntiAdblockRot;
        if (!rot.finalReloadedVids || typeof rot.finalReloadedVids.has !== 'function') {
            rot.finalReloadedVids = new Set();
        }
        if (typeof rot.stallDetected !== 'boolean') rot.stallDetected = false;
        if (typeof rot.zeroBufVid !== 'string') rot.zeroBufVid = '';
        if (typeof rot.zeroBufSince !== 'number') rot.zeroBufSince = 0;
        if (typeof rot.confirmKey !== 'string') rot.confirmKey = '';
        if (typeof rot.confirmCount !== 'number') rot.confirmCount = 0;
        if (!rot.state || !ROT_STATES.includes(rot.state)) {
            rot.state = rot.stickyState || 'param_first';
        }
        if (typeof rot.restoreVisibility !== 'function') {
            rot.restoreVisibility = () => restoreVisibility(win);
        }
        if (typeof rot.disable !== 'function') {
            rot.disable = () => {
                rot.state = 'none';
                rot.stallDetected = false;
                restoreVisibility(win);
            };
        }
    }
    return win.__supratubeAntiAdblockRot;
}

function appendReloadXhr(cpc) {
    if (!cpc || typeof cpc !== 'object') return;
    if (typeof cpc.referer === 'string' && !cpc.referer.endsWith('#reloadxhr')) {
        cpc.referer += '#reloadxhr';
    }
    cpc.lactMilliseconds = String(Date.now());
}

function transformPlayerPayload(msg, state, { inPlaylist = false } = {}) {
    if (!msg || typeof msg !== 'object' || !msg.context?.client) return false;
    if (msg.createCommentParams) return false;
    if (!state || state === 'none') return false;
    const nested = Boolean(msg.playerRequest && typeof msg.playerRequest === 'object');
    const pc = nested ? msg.playerRequest.playbackContext : msg.playbackContext;
    if (!pc || typeof pc !== 'object') return false;
    if ('vis' in pc || 'lactMilliseconds' in pc) return false;

    for (const target of [msg, msg.playerRequest, pc]) {
        if (target && ROT_PARAMS.has(target.params)) {
            try { delete target.params; } catch {}
        }
    }
    if (pc.adPlaybackContext && typeof pc.adPlaybackContext === 'object') {
        try {
            delete pc.adPlaybackContext.pyv;
            if (pc.adPlaybackContext.adType === 'AD_TYPE_INSTREAM') delete pc.adPlaybackContext.adType;
            if (Object.keys(pc.adPlaybackContext).length === 0) delete pc.adPlaybackContext;
        } catch {}
    }

    const putParams = val => {
        if (nested) msg.playerRequest.params = val;
        else msg.params = val;
        pc.params = val;
    };

    try {
        if (msg.context.client.configInfo && 'appInstallData' in msg.context.client.configInfo) {
            delete msg.context.client.configInfo.appInstallData;
        }
    } catch {}

    const isYahi = typeof msg.params === 'string' && msg.params.startsWith('YAHI');
    const cpc = pc.contentPlaybackContext;
    if (state === 'param_first') {
        if (isYahi) return false;
        putParams('eAFgAQ');
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'oaeb') {
        if (isYahi) return false;
        putParams('oAEBogYBLg');
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'param_second') {
        if (isYahi) return false;
        putParams('8AUB');
        if (!inPlaylist && msg.context.client.clientName === 'WEB') {
            msg.context.client.clientScreen = 'CHANNEL';
        }
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'pyv') {
        pc.adPlaybackContext = { ...(pc.adPlaybackContext || {}), pyv: true };
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'client_screen') {
        if (!inPlaylist && msg.context.client.clientName === 'WEB') {
            msg.context.client.clientScreen = 'CHANNEL';
        }
        appendReloadXhr(cpc);
        return true;
    }
    if (state === 'ad_type') {
        pc.adPlaybackContext = { ...(pc.adPlaybackContext || {}), adType: 'AD_TYPE_INSTREAM' };
        appendReloadXhr(cpc);
        return true;
    }
    return false;
}

function isRecoverablePlayabilityBlock(playabilityStatus, errText = '') {
    const status = String(playabilityStatus?.status || '');
    const errScreen = playabilityStatus?.errorScreen;
    if (EXCLUDED_PLAYABILITY_STATUSES.has(status)) return false;
    if (errScreen?.playerCaptchaViewModel) return false;
    const raw = String(errText || '');
    if (raw.includes('answer/2802245') || raw.includes('playerCaptchaViewModel')) return false;
    if (status === 'UNPLAYABLE') return true;
    return SOFT_BLOCK_ERROR_RE.test(raw) || ANTI_ADBLOCK_TEXT_RE.test(raw);
}

function isAdBlockActive(win, parseFn = NATIVE_JSON_PARSE) {
    try {
        const raw = win?.document?.documentElement?.dataset?.supratubeSettings;
        if (raw && typeof parseFn === 'function') {
            return resolveAdBlockEnabled(parseFn(raw));
        }
    } catch {}
    try {
        if (win?.localStorage?.getItem?.('supratube_enabled') === '0') return false;
        return win?.localStorage?.getItem?.('supratube_ad_skip_enabled') !== '0';
    } catch {
        return true;
    }
}

function inPlaylistFromContext(msg, win) {
    try {
        if (msg && (msg.playlistId || msg.playerRequest?.playlistId)) return true;
        const search = String(win?.location?.search || '');
        if (search && search.includes('list=')) return true;
    } catch {}
    return false;
}

function isRotationExcludedPath(win) {
    const path = String(win?.location?.pathname || '');
    const href = String(win?.location?.href || '');
    return path.startsWith('/shorts/') || path.startsWith('/tv') || href.includes('youtube.com/tv');
}
const UNSAFE_ENFORCE_BTN_RE = /permitir|allow|actualizar|refresh|continuar|continue/i;
const SAFE_CLOSE_LABEL_RE = /cerrar|close/i;
const ENFORCE_HINT_RE = /enforcement|adblock|bkaEnforcement|14746816|3037019/i;
const ENFORCE_JSON_FAST_RE = /nforcement|dBlock|bkaEnforcement|14746816/;
const SUPPORTED_POPUP_KILL_RE = /(adblock|enforcement|bka|ad_?block|survey|offers?|upgrade)/i;
const PLAYER_ERR_SELS = new Set(['yt-playability-error-supported-renderers', 'yt-player-error-message-renderer']);

function isAntiAdblockText(rawText) {
    return ANTI_ADBLOCK_TEXT_RE.test(String(rawText || ''));
}

function isEnforcementAction(action, stringifyFn = NATIVE_JSON_STRINGIFY) {
    if (!action || typeof action !== 'object') return false;
    const popup = action.openPopupAction?.popup || action.showDialogCommand?.dialog || action.modalWithTitleAndButtonRenderer;
    if (!popup || typeof popup !== 'object') return false;
    for (let i = 0; i < ENFORCEMENT_OBJ_KEYS.length; i++) {
        if (ENFORCEMENT_OBJ_KEYS[i] in popup) return true;
    }
    if (popup.confirmDialogRenderer || popup.dialogViewModel || popup.enforcementMessageViewModel) {
        try {
            const fn = stringifyFn || NATIVE_JSON_STRINGIFY;
            const s = typeof fn === 'function' ? fn(popup).slice(0, 2500) : '';
            if (ENFORCE_HINT_RE.test(s) || ANTI_ADBLOCK_TEXT_RE.test(s)) return true;
        } catch {}
    }
    return false;
}

function stripEnforcementPayload(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 14) return false;
    let changed = false;
    if (Array.isArray(obj)) {
        for (let i = obj.length - 1; i >= 0; i--) {
            if (isEnforcementAction(obj[i])) {
                try {
                    obj.splice(i, 1);
                    changed = true;
                } catch {}
                continue;
            }
            if (stripEnforcementPayload(obj[i], depth + 1)) changed = true;
        }
        return changed;
    }
    for (let i = 0; i < ENFORCEMENT_OBJ_KEYS.length; i++) {
        const k = ENFORCEMENT_OBJ_KEYS[i];
        if (k in obj) {
            try {
                delete obj[k];
                changed = true;
            } catch {}
        }
    }
    try {
        const mr = obj.auxiliaryUi?.messageRenderers;
        if (mr) {
            if ('upsellDialogRenderer' in mr) {
                delete mr.upsellDialogRenderer;
                changed = true;
            }
            for (let i = 0; i < ENFORCEMENT_OBJ_KEYS.length; i++) {
                const k = ENFORCEMENT_OBJ_KEYS[i];
                if (k in mr) {
                    delete mr[k];
                    changed = true;
                }
            }
        }
    } catch {}
    if (Array.isArray(obj.actions)) {
        const before = obj.actions.length;
        const nextActions = obj.actions.filter(a => !isEnforcementAction(a));
        if (nextActions.length !== before) {
            try {
                obj.actions = nextActions;
                changed = true;
            } catch {}
        }
    }
    if (Array.isArray(obj.entries) && obj.entries.length) {
        for (let n = obj.entries.length - 1; n >= 0; n--) {
            if (obj.entries[n]?.command?.reelWatchEndpoint?.adClientParams?.isAd === true) {
                try { obj.entries.splice(n, 1); } catch {}
            }
        }
    }
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
        const val = obj[keys[i]];
        if (val && typeof val === 'object') {
            if (stripEnforcementPayload(val, depth + 1)) changed = true;
        }
    }
    return changed;
}

function isAdItem(it) {
    if (!it || typeof it !== 'object') return false;
    for (let i = 0; i < AD_RENDERER_KEYS.length; i++) {
        if (AD_RENDERER_KEYS[i] in it) return true;
    }
    const wrap = it.richItemRenderer && it.richItemRenderer.content;
    if (wrap && typeof wrap === 'object') {
        for (let i = 0; i < AD_RENDERER_KEYS.length; i++) {
            if (AD_RENDERER_KEYS[i] in wrap) return true;
        }
    }
    return false;
}

function pruneAdObject(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 14) return;
    if (depth === 0) {
        try { stripEnforcementPayload(obj, 0); } catch {}
    }
    for (let i = 0; i < AD_PRUNE_KEYS.length; i++) {
        if (AD_PRUNE_KEYS[i] in obj) {
            try { delete obj[AD_PRUNE_KEYS[i]]; } catch {}
        }
    }
    try {
        const mr = obj.auxiliaryUi?.messageRenderers;
        if (mr) {
            delete mr.enforcementMessageViewModel;
            delete mr.upsellDialogRenderer;
        }
    } catch {}

    if (Array.isArray(obj.entries) && obj.entries.length) {
        for (let n = obj.entries.length - 1; n >= 0; n--) {
            if (obj.entries[n]?.command?.reelWatchEndpoint?.adClientParams?.isAd === true) {
                try { obj.entries.splice(n, 1); } catch {}
            }
        }
    }
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
        const val = obj[keys[i]];
        if (Array.isArray(val) && val.length) {
            for (let n = val.length - 1; n >= 0; n--) {
                if (isAdItem(val[n])) {
                    try { val.splice(n, 1); } catch {}
                }
            }
        }
    }
    for (let i = 0; i < keys.length; i++) {
        const val = obj[keys[i]];
        if (val && typeof val === 'object') {
            pruneAdObject(val, depth + 1);
        }
    }
}

let _layer0Installed = false;

function installLayer0AdPrune(win = typeof window !== 'undefined' ? window : null) {
    if (!win || (_layer0Installed && win.__supratubeLayer0Pruned)) return;
    _layer0Installed = true;
    win.__supratubeLayer0Pruned = true;

    const rot = getAntiAdblockRotator(win);
    const nativeParse = typeof win.__supratubeNativeJsonParse === 'function'
        ? win.__supratubeNativeJsonParse
        : (typeof win.JSON?.parse === 'function' ? win.JSON.parse : JSON.parse).bind(win.JSON || JSON);
    const nativeStringify = typeof win.__supratubeNativeJsonStringify === 'function'
        ? win.__supratubeNativeJsonStringify
        : (typeof win.JSON?.stringify === 'function' ? win.JSON.stringify : JSON.stringify).bind(win.JSON || JSON);
    const isActive = () => isAdBlockActive(win, nativeParse);
    let inWrappedParse = false;
    let inWrappedStringify = false;
    const pruneByMode = obj => {
        if (!obj || typeof obj !== 'object' || !isActive()) return;
        pruneAdObject(obj, 0);
    };
    const rewriteOutboundBody = bodyStr => {
        try {
            if (typeof bodyStr !== 'string') return null;
            if (!bodyStr.includes('"contentPlaybackContext"') && !bodyStr.includes('"adSignalsInfo"')) return null;
            if (!isActive() || isRotationExcludedPath(win)) return null;
            const state = rot.state;
            if (!state || state === 'none') {
                if (state === 'none') restoreVisibility(win);
                return null;
            }
            const parsed = nativeParse(bodyStr);
            if (!transformPlayerPayload(parsed, state, { inPlaylist: inPlaylistFromContext(parsed, win) })) {
                return null;
            }
            patchVisibilityVisible(win);
            return nativeStringify(parsed);
        } catch {
            return null;
        }
    };

    try {
        const desc = Object.getOwnPropertyDescriptor(win, 'google_ad_status');
        if (!desc || desc.configurable !== false) {
            Object.defineProperty(win, 'google_ad_status', {
                configurable: true,
                enumerable: true,
                get() { return 1; },
                set() {}
            });
        }
    } catch {
        try { win.google_ad_status = 1; } catch {}
    }

    const trapInitialObj = name => {
        try {
            const desc = Object.getOwnPropertyDescriptor(win, name);
            if (!desc || desc.configurable !== false) {
                let _val = win[name];
                if (_val && typeof _val === 'object') {
                    try { pruneByMode(_val); } catch {}
                }
                Object.defineProperty(win, name, {
                    configurable: true,
                    get() { return _val; },
                    set(v) {
                        try { pruneByMode(v); } catch {}
                        _val = v;
                    }
                });
            } else if (win[name] && typeof win[name] === 'object') {
                try { pruneByMode(win[name]); } catch {}
            }
        } catch {}
    };
    trapInitialObj('ytInitialPlayerResponse');

    try {
        const respProto = win.Response?.prototype;
        if (respProto && typeof respProto.json === 'function' && !respProto.__supratubeJsonTrapped) {
            respProto.__supratubeJsonTrapped = true;
            const origRespJson = respProto.json;
            respProto.json = function () {
                const url = String(this?.url || '');
                const p = origRespJson.apply(this, arguments);
                if (!API_PRUNE_RE.test(url) && !/\/(player|next|watch)\b/.test(url)) return p;
                return p.then(data => {
                    try {
                        if (data && typeof data === 'object') pruneByMode(data);
                    } catch {}
                    return data;
                });
            };
        }
    } catch {}

    // TextEncoder.prototype.encode outbound hook (direct fast wrapper)
    try {
        const teProto = win.TextEncoder?.prototype;
        if (teProto && typeof teProto.encode === 'function' && !teProto.encode.__supratubeTextEncoderTrapped) {
            const origEncode = teProto.encode;
            const wrappedEncode = function (input) {
                if (typeof input === 'string' && input.length >= 40) {
                    try {
                        const nb = rewriteOutboundBody(input);
                        if (nb) return origEncode.call(this, nb);
                    } catch {}
                }
                return origEncode.apply(this, arguments);
            };
            wrappedEncode.__supratubeTextEncoderTrapped = true;
            teProto.encode = wrappedEncode;
        }
    } catch {}

    try {
        const jsonObj = win.JSON;
        if (jsonObj && typeof jsonObj.parse === 'function' && !jsonObj.parse.__supratubeJsonParseTrapped) {
            const origJsonParse = jsonObj.parse;
            const wrappedParse = function (text, reviver) {
                const result = origJsonParse.apply(this, arguments);
                if (inWrappedParse || typeof text !== 'string' || text.length < 40 || !result || typeof result !== 'object') {
                    return result;
                }
                inWrappedParse = true;
                try {
                    const pr = result.playerResponse || result;
                    if (Array.isArray(pr.messages) && pr.messages.length && !isRotationExcludedPath(win)) {
                        pr.messages = pr.messages.filter(m => !(m && (m.youThereRenderer || m.youThereData)));
                    }
                    const ps = pr.playabilityStatus;
                    const hasPlayerShape = Boolean(pr.responseContext || ps);
                    const hasEnforceHint = text.length > 150 && ENFORCE_JSON_FAST_RE.test(text);
                    if ((hasPlayerShape || hasEnforceHint) && isActive()) {
                        if (hasPlayerShape && !isRotationExcludedPath(win) && !win.__supratubeInternalApiDepth) {
                            const vid = pr.videoDetails?.videoId || '';
                            const curUrlVid = (() => {
                                try {
                                    const m = String(win?.location?.search || '').match(/[?&]v=([^&#]+)/);
                                    return m ? decodeURIComponent(m[1]) : '';
                                } catch {
                                    return '';
                                }
                            })();
                            if (!vid || !curUrlVid || vid === curUrlVid) {
                                if (vid) rot.trackVideo(vid);
                                if (ps?.status === 'OK') {
                                    rot.markPlayable(vid);
                                } else if (ps && isRecoverablePlayabilityBlock(ps, origJsonStringifySafe(ps.errorScreen, nativeStringify))) {
                                    const activeVidEl = win?.document?.querySelector?.('#movie_player video, video.html5-main-video');
                                    const healthyPlaying = Boolean(activeVidEl && !activeVidEl.paused && activeVidEl.readyState >= 3 && activeVidEl.currentTime > 0.5);
                                    if (!healthyPlaying) {
                                        rot.advanceState();
                                    }
                                }
                            }
                            const curState = rot.state;
                            if (curState === 'param_first') {
                                const href = String(win?.location?.href || '');
                                if (pr.playerConfig?.audioConfig?.muteOnStart && (href.includes('/watch') || (pr.cards && !ps?.miniplayer))) {
                                    try { delete pr.playerConfig.audioConfig.muteOnStart; } catch {}
                                }
                            } else if (curState === 'ad_type' && pr.playerConfig?.granularVariableSpeedConfig) {
                                pr.playerConfig.granularVariableSpeedConfig.minimumPlaybackRate = 25;
                                pr.playerConfig.granularVariableSpeedConfig.maximumPlaybackRate = 200;
                            }
                        }
                        if (hasEnforceHint) {
                            stripEnforcementPayload(result, 0);
                        }
                    }
                } catch {} finally {
                    inWrappedParse = false;
                }
                return result;
            };
            wrappedParse.__supratubeJsonParseTrapped = true;
            wrappedParse.__supratubeTrapped = true;
            try { Object.defineProperty(jsonObj, 'parse', { value: wrappedParse, configurable: true, writable: true }); }
            catch { jsonObj.parse = wrappedParse; }
        }
        if (jsonObj && typeof jsonObj.stringify === 'function' && !jsonObj.stringify.__supratubeJsonStringifyTrapped) {
            const origJsonStringify = jsonObj.stringify;
            const wrappedStringify = function (value) {
                if (inWrappedStringify) {
                    return origJsonStringify.apply(this, arguments);
                }
                inWrappedStringify = true;
                try {
                    const state = rot.state;
                    if (
                        value &&
                        typeof value === 'object' &&
                        value.context?.client &&
                        !isRotationExcludedPath(win) &&
                        state &&
                        state !== 'none' &&
                        (value.playbackContext || value.playerRequest?.playbackContext) &&
                        isActive()
                    ) {
                        const apc = (value.playerRequest?.playbackContext || value.playbackContext)?.adPlaybackContext;
                        if (!apc || apc.pyv === true || apc.adType === 'AD_TYPE_INSTREAM') {
                            if (transformPlayerPayload(value, state, { inPlaylist: inPlaylistFromContext(value, win) })) {
                                patchVisibilityVisible(win);
                            }
                        }
                    }
                } catch {} finally {
                    inWrappedStringify = false;
                }
                return origJsonStringify.apply(this, arguments);
            };
            wrappedStringify.__supratubeJsonStringifyTrapped = true;
            wrappedStringify.__supratubeTrapped = true;
            try { Object.defineProperty(jsonObj, 'stringify', { value: wrappedStringify, configurable: true, writable: true }); }
            catch { jsonObj.stringify = wrappedStringify; }
        }
    } catch {}

    try {
        if (typeof win.setTimeout === 'function' && !win.setTimeout.__supratubeTimeoutTrap && !win.__supratubeTimeoutTrap) {
            win.__supratubeTimeoutTrap = true;
            const origSetTimeout = win.setTimeout;
            const wrappedTimeout = function (cb, delay) {
                const ctx = this == null ? win : this;
                if (delay === 17000 && typeof cb === 'function') {
                    try {
                        if (Function.prototype.toString.call(cb).includes('[native code]') && isActive()) {
                            const nextArgs = Array.prototype.slice.call(arguments);
                            nextArgs[1] = 17;
                            return origSetTimeout.apply(ctx, nextArgs);
                        }
                    } catch {}
                }
                return origSetTimeout.apply(ctx, arguments);
            };
            wrappedTimeout.__supratubeTimeoutTrap = true;
            win.setTimeout = wrappedTimeout;
        }
    } catch {}

    try {
        const origFetch = win.fetch;
        if (typeof origFetch === 'function') {
            win.fetch = function (input, init) {
                if (init && init.__stInternalProbe === true) {
                    return origFetch.call(this == null ? win : this, input, init);
                }
                let url = '';
                try { url = typeof input === 'string' ? input : (input?.url || ''); } catch {}
                try {
                    if (API_PRUNE_RE.test(url) && init && typeof init.body === 'string') {
                        const nb = rewriteOutboundBody(init.body);
                        if (nb) init = { ...init, body: nb };
                    }
                } catch {}
                const p = origFetch.call(this == null ? win : this, input, init);
                if (!API_PRUNE_RE.test(url)) return p;
                return p.then(resp => {
                    try {
                        if (!resp || !resp.ok) return resp;
                        const ct = resp.headers?.get('content-type') || '';
                        if (!ct.includes('json')) return resp;
                        return resp.clone().text().then(txt => {
                            try {
                                const trimmed = txt.trimStart();
                                if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) {
                                    return resp;
                                }
                                if (API_FAST_SKIP_RE.test(url) && !AD_PAYLOAD_FAST_RE.test(txt)) {
                                    return resp;
                                }
                                const parsed = nativeParse(txt);
                                pruneByMode(parsed);
                                const headers = new Headers(resp.headers);
                                headers.delete('content-length');
                                headers.delete('content-encoding');
                                const outResp = new Response(nativeStringify(parsed), {
                                    status: resp.status,
                                    statusText: resp.statusText,
                                    headers
                                });
                                if (resp.url) {
                                    try { Object.defineProperty(outResp, 'url', { value: resp.url, configurable: true }); } catch {}
                                }
                                return outResp;
                            } catch {
                                return resp;
                            }
                        }).catch(() => resp);
                    } catch {
                        return resp;
                    }
                });
            };
        }
    } catch {}

    try {
        const XHR = win.XMLHttpRequest;
        const proto = XHR?.prototype;
        if (proto && !proto.__supratubePruned) {
            proto.__supratubePruned = true;
            const origOpen = proto.open;
            const origSend = proto.send;
            proto.open = function (method, url) {
                this.__stUrl = String(url || '');
                return origOpen.apply(this, arguments);
            };
            proto.send = function (body) {
                let finalBody = body;
                try {
                    if (!origSend.__supratubeXhrSendTrapped) {
                        const isArr = Array.isArray(body);
                        const raw = isArr ? body[0] : body;
                        if (typeof raw === 'string' && (API_PRUNE_RE.test(this.__stUrl || '') || raw.includes('"contentPlaybackContext"') || raw.includes('"adSignalsInfo"'))) {
                            const nb = rewriteOutboundBody(raw);
                            if (nb) {
                                if (isArr) body[0] = nb;
                                else finalBody = nb;
                            }
                        }
                    }
                } catch {}
                if (API_PRUNE_RE.test(this.__stUrl || '')) {
                    this.addEventListener?.('readystatechange', () => {
                        if (this.readyState !== 4 || this.__stParsedDone) return;
                        try {
                            if (this.responseType === '' || this.responseType === 'text') {
                                const raw = this.responseText;
                                if (raw && raw[0] === '{') {
                                    if (API_FAST_SKIP_RE.test(this.__stUrl || '') && !AD_PAYLOAD_FAST_RE.test(raw)) {
                                        this.__stParsedDone = true;
                                        return;
                                    }
                                    const data = nativeParse(raw);
                                    pruneByMode(data);
                                    const clean = nativeStringify(data);
                                    Object.defineProperty(this, 'responseText', { value: clean, configurable: true });
                                    Object.defineProperty(this, 'response', { value: clean, configurable: true });
                                }
                            } else if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
                                pruneByMode(this.response);
                            }
                        } catch {}
                        this.__stParsedDone = true;
                    });
                }
                return origSend.call(this, finalBody);
            };
            if (!origSend.__supratubeXhrSendTrapped) {
                proto.send.__supratubeXhrSendTrapped = true;
            }
        }
    } catch {}
}

function origJsonStringifySafe(obj, stringifyFn = NATIVE_JSON_STRINGIFY) {
    try {
        const fn = stringifyFn || NATIVE_JSON_STRINGIFY || JSON.stringify;
        return fn(obj || {});
    } catch { return ''; }
}

function syncAdStylesState(doc = typeof document !== 'undefined' ? document : null, enabled = true) {
    try {
        if (!doc?.documentElement?.dataset) return;
        if (enabled !== false) doc.documentElement.dataset.supratubeAdblock = '1';
        else delete doc.documentElement.dataset.supratubeAdblock;
    } catch {}
}

let _adCssInjected = false;

function injectAdStyles(doc = typeof document !== 'undefined' ? document : null, enabled = true) {
    syncAdStylesState(doc, enabled);
    if (_adCssInjected || !doc || doc.getElementById?.('supratube-ad-css') || doc.documentElement?.dataset?.supratubeAdCss === '1') return;
    const p = 'html[data-supratube-adblock="1"] ';
    const css = `
        ${p}ytd-action-companion-ad-renderer, ${p}ytd-display-ad-renderer,
        ${p}ytd-video-masthead-ad-v3-renderer, ${p}ytd-overlay-ad-renderer,
        ${p}ytd-promoted-sparkles-web-renderer, ${p}ytd-promoted-video-renderer,
        ${p}ytd-search-pyv-renderer, ${p}ytd-ad-slot-renderer, ${p}yt-about-this-ad-renderer,
        ${p}.ytd-banner-promo-renderer, ${p}#masthead-ad, ${p}ytd-mealbar-promo-renderer,
        ${p}tp-yt-paper-dialog:has(ytd-mealbar-promo-renderer),
        ${p}ytd-in-feed-ad-layout-renderer, ${p}ytd-statement-banner-renderer,
        ${p}ytd-brand-video-singleton-renderer, ${p}#player-ads, ${p}.ytd-ad-slot-renderer,
        ${p}ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
        ${p}ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer),
        ${p}.ytp-ce-element, ${p}.ytp-cards-teaser, ${p}.ytp-ad-overlay-container,
        ${p}.ytp-ad-overlay-slot
        { display: none !important; }

        ${p}.ytp-ad-text-overlay, ${p}.ytp-ad-timed-pie-countdown-container,
        ${p}.ytp-ad-image-overlay
        { visibility: hidden !important; opacity: 0 !important; }

        ${p}ytd-enforcement-message-view-model, ${p}.ytd-enforcement-message-view-model,
        ${p}tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
        ${p}tp-yt-paper-dialog:has(#feedback.ytd-enforcement-message-view-model),
        ${p}yt-dialog-view-model:has(ytd-enforcement-message-view-model),
        ${p}yt-notification-action-renderer:has(a[href*="help.youtube.com/answer/14746816"]),
        ${p}yt-notification-action-renderer:has(a[href*="support.google.com/youtube/answer/3037019"]),
        ${p}tp-yt-paper-toast:has(a[href*="support.google.com/youtube/answer/3037019"]),
        ${p}tp-yt-paper-toast:has(a[href*="help.youtube.com/answer/14746816"])
        { display: none !important; }
    `;
    try {
        if (typeof GM_addStyle === 'function') {
            GM_addStyle(css);
            _adCssInjected = true;
            if (doc.documentElement?.dataset) doc.documentElement.dataset.supratubeAdCss = '1';
            return;
        }
    } catch {}
    const target = doc.head || doc.documentElement;
    if (!target) return;
    const style = doc.createElement('style');
    style.id = 'supratube-ad-css';
    style.textContent = css;
    target.appendChild(style);
    _adCssInjected = true;
    if (doc.documentElement?.dataset) doc.documentElement.dataset.supratubeAdCss = '1';
}

function isAdElementVisible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
    if ('offsetParent' in el && el.offsetParent === null) return false;
    return true;
}

function isAdPlaying(player) {
    if (!player) return false;
    if (player.classList?.contains('ad-showing') || player.classList?.contains('ad-interrupting')) {
        return true;
    }
    return Boolean(
        isAdElementVisible(player.querySelector?.('.ytp-ad-countdown')) ||
        isAdElementVisible(player.querySelector?.('.ytp-ad-simple-ad-badge')) ||
        isAdElementVisible(player.querySelector?.('.ytp-ad-persistent-progress-bar-container'))
    );
}

function getSkipBtn(player) {
    if (!player?.querySelector) return null;
    for (let i = 0; i < SKIP_SELECTORS.length; i++) {
        const btn = player.querySelector(SKIP_SELECTORS[i]);
        if (btn && btn.offsetParent !== null) return btn;
    }
    return null;
}

function hasEnforcementLink(el) {
    if (!el?.querySelector) return false;
    return Boolean(
        el.querySelector('a[href*="help.youtube.com/answer/14746816"], a[href*="support.google.com/youtube/answer/3037019"]')
    );
}

function clickSafeDismissButton(container) {
    if (!container?.querySelectorAll) return false;
    const candidates = container.querySelectorAll(
        '#dismiss-button button, #dismiss-button, button[aria-label*="cerrar" i], button[aria-label*="close" i], [id*="dismiss"] button'
    );
    for (let i = 0; i < candidates.length; i++) {
        const btn = candidates[i];
        const txt = String(btn?.textContent || '').trim();
        if (txt && UNSAFE_ENFORCE_BTN_RE.test(txt)) continue;
        try {
            btn.click?.();
            return true;
        } catch {}
    }
    return false;
}

function clickExplicitCloseIcon(container) {
    if (!container?.querySelectorAll) return false;
    const candidates = container.querySelectorAll('button[aria-label], [role="button"][aria-label]');
    for (let i = 0; i < candidates.length; i++) {
        const btn = candidates[i];
        const label = String(btn?.getAttribute?.('aria-label') || '');
        const txt = String(btn?.textContent || '').trim();
        if (!SAFE_CLOSE_LABEL_RE.test(label)) continue;
        if (txt && UNSAFE_ENFORCE_BTN_RE.test(txt)) continue;
        try {
            btn.click?.();
            return true;
        } catch {}
    }
    return false;
}

function removeDialogContainer(node) {
    const wrap = node?.closest?.('tp-yt-paper-dialog, yt-dialog-view-model, yt-dialog-container, [role="dialog"]');
    const target = (wrap && String(wrap.tagName || '').toUpperCase() !== 'YTD-POPUP-CONTAINER') ? wrap : node;
    try { target?.remove?.(); } catch {}
}

function dismissEnforcement(
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    { player = null, video = null, videoId = '' } = {}
) {
    // Step A: runtime config suppression
    try {
        const popups = win?.yt?.config_?.openPopupConfig?.supportedPopups;
        if (popups && typeof popups === 'object') {
            const keys = Object.keys(popups);
            for (let i = 0; i < keys.length; i++) {
                const k = keys[i];
                if (SUPPORTED_POPUP_KILL_RE.test(k)) popups[k] = false;
            }
        }
    } catch {}
    try {
        const d = win?.ytcfg?.data_?.PLAYER_VARS;
        if (d) d.ad3_module = '0';
    } catch {}
    try {
        const flags = win?.ytcfg?.data_?.EXPERIMENT_FLAGS;
        if (flags && typeof flags === 'object') {
            if ('web_enable_ad_enforcement' in flags) flags.web_enable_ad_enforcement = false;
            if ('kevlar_adblock_enforcement' in flags) flags.kevlar_adblock_enforcement = false;
        }
    } catch {}

    let killedPopup = false;
    let killedPlayerBlock = false;
    const activePlayer = player || doc?.getElementById?.('movie_player') || doc?.querySelector?.('#movie_player');

    // Step B: surgical DOM removal (never click "Permitir anuncios" or "Actualizar página")
    if (doc) {
        for (let i = 0; i < ENFORCEMENT_SELS.length; i++) {
            const sel = ENFORCEMENT_SELS[i];
            const nodes = doc.querySelectorAll?.(sel) || (() => {
                const single = doc.querySelector?.(sel);
                return single ? [single] : [];
            })();
            const isPlayerErrSel = PLAYER_ERR_SELS.has(sel);
            for (let n = 0; n < nodes.length; n++) {
                const modal = nodes[n];
                if (!modal) continue;
                if (isPlayerErrSel) {
                    const hasEnforceChild = Boolean(modal.querySelector?.('ytd-enforcement-message-view-model, .ytd-enforcement-message-view-model'));
                    if (!hasEnforceChild && !isAntiAdblockText(modal.textContent)) continue;
                    killedPlayerBlock = true;
                } else {
                    killedPopup = true;
                    if (activePlayer?.contains?.(modal) || modal.closest?.('#movie_player')) {
                        killedPlayerBlock = true;
                    }
                }
                clickSafeDismissButton(modal);
                removeDialogContainer(modal);
            }
        }

        const dialogs = doc.querySelectorAll?.('tp-yt-paper-dialog, yt-dialog-view-model, yt-dialog-container, [role="dialog"], [aria-modal="true"]') || [];
        for (let i = 0; i < dialogs.length; i++) {
            const dlg = dialogs[i];
            if (!dlg || dlg.style?.display === 'none') continue;
            if (String(dlg.tagName || '').toUpperCase() === 'YTD-POPUP-CONTAINER') continue;
            if (
                String(dlg.tagName || '').toUpperCase() === 'YT-CONFIRM-DIALOG-RENDERER' ||
                dlg.querySelector?.('yt-confirm-dialog-renderer') ||
                YOU_THERE_TEXT_RE.test(String(dlg.textContent || ''))
            ) {
                continue;
            }
            const matches = Boolean(
                dlg.querySelector?.('ytd-enforcement-message-view-model, .ytd-enforcement-message-view-model') ||
                hasEnforcementLink(dlg) ||
                isAntiAdblockText(dlg.textContent)
            );
            if (!matches) continue;
            clickExplicitCloseIcon(dlg);
            removeDialogContainer(dlg);
            killedPopup = true;
        }

        const toasts = doc.querySelectorAll?.('yt-notification-action-renderer, tp-yt-paper-toast') || [];
        for (let i = 0; i < toasts.length; i++) {
            const toast = toasts[i];
            if (!toast) continue;
            if (hasEnforcementLink(toast) || isAntiAdblockText(toast.textContent)) {
                const target = toast.closest?.('tp-yt-paper-toast') || toast;
                try { target.remove?.(); } catch {}
                killedPopup = true;
            }
        }
    }

    // Step C: backdrop cleanup + scroll unlock + auto-resume video
    const activeVideo = video || activePlayer?.querySelector?.('video') || doc?.querySelector?.('video.html5-main-video, video');
    if (doc && (killedPopup || killedPlayerBlock)) {
        const backdrops = doc.querySelectorAll?.('tp-yt-iron-overlay-backdrop') || (() => {
            const one = doc.querySelector?.('tp-yt-iron-overlay-backdrop');
            return one ? [one] : [];
        })();
        for (let i = 0; i < backdrops.length; i++) {
            try { backdrops[i].removeAttribute?.('opened'); } catch {}
            try { backdrops[i].remove?.(); } catch {}
        }
        try {
            if (doc.documentElement?.style) {
                doc.documentElement.style.overflow = '';
                doc.documentElement.style.overflowY = '';
            }
        } catch {}
        try {
            if (doc.body?.style) {
                doc.body.style.overflow = '';
                doc.body.style.overflowY = '';
            }
        } catch {}
        if (activeVideo && activeVideo.paused && !activeVideo.ended) {
            try { activeVideo.play?.()?.catch?.(() => {}); } catch {}
            const schedule = typeof win?.setTimeout === 'function' ? win.setTimeout.bind(win) : (typeof setTimeout === 'function' ? setTimeout : null);
            if (schedule) {
                schedule(() => {
                    try {
                        if (activeVideo.paused && !activeVideo.ended) {
                            activeVideo.play?.()?.catch?.(() => {});
                        }
                    } catch {}
                }, 220);
            }
        }
    }

    // Step D: 2026 native player recovery (AdGuard + uBlock rotation)
    let needsPlayerRecovery = killedPlayerBlock;
    let errScreenEl = null;
    let watchUnavailableEl = null;
    const rot = getAntiAdblockRotator(win);
    try {
        const pr = activePlayer?.getPlayerResponse?.();
        const ps = pr?.playabilityStatus;
        if (!needsPlayerRecovery && ps && isRecoverablePlayabilityBlock(ps, origJsonStringifySafe(ps.errorScreen))) {
            needsPlayerRecovery = true;
        }
        if (doc) {
            errScreenEl = doc.querySelector?.('yt-playability-error-supported-renderers#error-screen, #movie_player > .ytp-error') || null;
            watchUnavailableEl = doc.querySelector?.('ytd-watch-flexy[player-unavailable]') || null;
            const realUnavailable = Boolean(doc.querySelector?.('yt-playability-error-supported-renderers#error-screen a[href*="answer/2802245"]'));
            if (!needsPlayerRecovery && !realUnavailable && !EXCLUDED_PLAYABILITY_STATUSES.has(String(ps?.status || '')) && !ps?.errorScreen?.playerCaptchaViewModel) {
                if (errScreenEl || watchUnavailableEl) {
                    const txt = String(errScreenEl?.textContent || watchUnavailableEl?.textContent || '');
                    const vd = activePlayer?.getVideoData?.();
                    if (SOFT_BLOCK_ERROR_RE.test(txt) || isAntiAdblockText(txt) || (vd && vd.errorCode != null)) {
                        needsPlayerRecovery = true;
                    }
                }
            }
        }
        if (!needsPlayerRecovery && activePlayer?.getStatsForNerds && activePlayer?.getPlayerStateObject) {
            const stObj = activePlayer.getPlayerStateObject();
            const stats = activePlayer.getStatsForNerds();
            const stallNow = Date.now();
            const curStallVid = String(videoId || activePlayer.getVideoData?.()?.video_id || '').trim();
            const isZeroBufStall = Boolean(
                stObj?.isBuffering &&
                stats?.buffer_health_seconds === '0.00 s' &&
                stats?.resolution === '0x0' &&
                (!activeVideo || (Number(activeVideo.readyState) || 0) < 2)
            );
            if (isZeroBufStall && curStallVid) {
                if (rot.zeroBufVid !== curStallVid || !rot.zeroBufSince) {
                    rot.zeroBufVid = curStallVid;
                    rot.zeroBufSince = stallNow;
                } else if (stallNow - rot.zeroBufSince >= 4500) {
                    needsPlayerRecovery = true;
                }
            } else {
                rot.zeroBufVid = '';
                rot.zeroBufSince = 0;
            }
        }
        if (!needsPlayerRecovery && rot.stallDetected) {
            needsPlayerRecovery = true;
        }
    } catch {}

    const reloadActivePlayer = (vid, startSec) => {
        let listId = '';
        try {
            const search = String(win?.location?.search || '');
            const m = search.match(/[?&]list=([^&#]+)/);
            if (m) listId = decodeURIComponent(m[1]);
        } catch {}
        try {
            if (listId) {
                activePlayer.loadVideoById({ videoId: vid, startSeconds: startSec, list: listId, listType: 'playlist' });
            } else {
                activePlayer.loadVideoById(vid, startSec);
            }
        } catch {
            try { activePlayer.loadVideoById(vid, startSec); } catch {}
        }
    };

    if (needsPlayerRecovery && activePlayer && win) {
        if (doc) {
            const confirmDialogs = doc.querySelectorAll?.('yt-confirm-dialog-renderer, tp-yt-paper-dialog[opened]:not([hidden])') || [];
            for (let i = 0; i < confirmDialogs.length; i++) {
                const cd = confirmDialogs[i];
                if (!cd || cd.hidden || cd.style?.display === 'none' || cd.closest?.('[hidden]')) continue;
                if (
                    String(cd.tagName || '').toUpperCase() === 'YT-CONFIRM-DIALOG-RENDERER' ||
                    YOU_THERE_TEXT_RE.test(String(cd.textContent || ''))
                ) {
                    return Boolean(killedPopup || killedPlayerBlock);
                }
            }
        }
        if (errScreenEl?.style) {
            try { errScreenEl.style.display = 'none'; } catch {}
        }
        if (watchUnavailableEl?.removeAttribute) {
            try { watchUnavailableEl.removeAttribute('player-unavailable'); } catch {}
        }
        const vid = String(videoId || activePlayer.getVideoData?.()?.video_id || '').trim();
        const urlVid = (() => {
            try {
                const m = String(win?.location?.search || '').match(/[?&]v=([^&#]+)/);
                return m ? decodeURIComponent(m[1]) : '';
            } catch {
                return '';
            }
        })();
        if (vid && urlVid && vid !== urlVid) {
            return Boolean(killedPopup || killedPlayerBlock);
        }
        if (vid) {
            rot.trackVideo(vid);
            const now = Date.now();
            const startSec = Math.max(0, Math.floor(Number(activeVideo?.currentTime) || 0));
            if (rot.state === 'none') {
                rot.restoreVisibility?.();
                if (rot.finalReloadedVids?.has(vid)) {
                    return Boolean(killedPopup || killedPlayerBlock);
                }
                if (typeof activePlayer.loadVideoById === 'function') {
                    rot.finalReloadedVids?.add(vid);
                    rot.lastReloadAt = now;
                    rot.stallDetected = false;
                    rot.zeroBufSince = 0;
                    rot.zeroBufVid = '';
                    reloadActivePlayer(vid, startSec);
                    return true;
                }
                return Boolean(killedPopup || killedPlayerBlock);
            }
            if (
                typeof activePlayer.loadVideoById === 'function' &&
                (rot.lastReloadAt === 0 || now - rot.lastReloadAt >= FINAL_RELOAD_COOLDOWN_MS)
            ) {
                if (rot.reloadCountForVid > 0) {
                    rot.advanceState(now);
                }
                if (rot.state === 'none') {
                    rot.restoreVisibility?.();
                    if (rot.finalReloadedVids?.has(vid)) {
                        return Boolean(killedPopup || killedPlayerBlock);
                    }
                    rot.finalReloadedVids?.add(vid);
                }
                rot.reloadCountForVid++;
                rot.lastReloadAt = now;
                rot.stallDetected = false;
                rot.zeroBufSince = 0;
                rot.zeroBufVid = '';
                reloadActivePlayer(vid, startSec);
            }
            return true;
        }
    }

    return Boolean(killedPopup || killedPlayerBlock);
}

function trySkipAd({ enabled, player, video, state, doc, win, videoId = '' }) {
    if (!enabled) return false;
    const btn = getSkipBtn(player);
    if (btn) {
        if (video && isFinite(video.duration) && video.duration > 0) {
            try { video.currentTime = video.duration - 0.1; } catch {}
        }
        try {
            if (typeof MouseEvent === 'function' && win) {
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: win }));
            }
            btn.click();
        } catch {}
        if (video) {
            video.playbackRate = 1;
            video.muted = false;
            if (state.adSpeedActive) video.volume = state.prevVolume;
        }
        state.adSpeedActive = false;
        return true;
    }

    const adActive = isAdPlaying(player);
    if (video && adActive && !state.adSpeedActive) {
        state.adSpeedActive = true;
        state.prevVolume = typeof video.volume === 'number' ? video.volume : 1;
        video.playbackRate = 16;
        video.muted = true;
    } else if (video && !adActive && state.adSpeedActive) {
        video.playbackRate = 1;
        video.muted = false;
        video.volume = state.prevVolume;
        state.adSpeedActive = false;
    }

    if (player?.querySelectorAll) {
        player.querySelectorAll('.ytp-ad-overlay-close-button, .ytp-ad-overlay-slot-close-button').forEach(b => {
            try { b.click(); } catch {}
        });
    }
    dismissEnforcement(doc, win, { player, video, videoId });
    return adActive;
}

// --- sponsorblock.js ---
const SPONSOR_CATEGORY_SET = new Set(SPONSOR_CATEGORIES);
const DEARROWS_MAX_CACHE = 2000;
const DEARROWS_MAX_CONCURRENT = 8;
const DEARROW_THUMB_IMG_SELECTOR = 'ytd-thumbnail img, yt-thumbnail-view-model img, yt-lockup-view-model img, ytd-playlist-thumbnail img, yt-collection-thumbnail-view-model img, a#thumbnail img, a.yt-lockup-view-model__content-image img';
const DEARROW_CARD_SELECTOR = 'yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-reel-item-renderer, ytd-playlist-renderer, ytd-radio-renderer, ytd-playlist-panel-video-renderer, ytd-playlist-video-renderer';
const DEARROW_THUMB_WRAPPER_SELECTOR = 'ytd-thumbnail, yt-thumbnail-view-model, ytd-playlist-thumbnail, yt-collection-thumbnail-view-model, a#thumbnail, a.yt-lockup-view-model__content-image';
const DEARROW_CSS_ID = 'supratube-dearrow-css';
let _dearrowCssInjected = false;

function syncDearrowShieldState(doc = typeof document !== 'undefined' ? document : null, enabled = true) {
    try {
        const ds = doc?.documentElement?.dataset;
        if (!ds) return;
        if (enabled !== false) ds.supratubeDearrow = '1';
        else delete ds.supratubeDearrow;
    } catch {}
}

const SIMPLE_THUMB_PALETTE = Object.freeze([
    '#14532d',
    '#86efac',
    '#065f46',
    '#bef264',
    '#1e3a8a',
    '#7dd3fc',
    '#4c1d95',
    '#d8b4fe',
    '#7f1d1d',
    '#fda4af',
    '#115e59',
    '#67e8f9',
    '#9a3412',
    '#fde047',
    '#1e293b',
    '#fdba74'
]);

const SIMPLE_THUMB_STOPWORDS = new Set([
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas',
    'de', 'del', 'en', 'con', 'por', 'para', 'sin', 'sobre', 'entre',
    'que', 'como', 'cómo', 'cuando', 'cuándo', 'donde', 'dónde', 'quien', 'quién', 'cual', 'cuál',
    'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'eso', 'esto',
    'muy', 'mas', 'más', 'pero', 'sino', 'porque', 'tambien', 'también',
    'todo', 'toda', 'todos', 'todas', 'aqui', 'aquí', 'asi', 'así',
    'ver', 'hoy', 'nuevo', 'nueva', 'video', 'vídeo', 'official', 'oficial',
    'full', 'complete', 'hd', '4k', '1080p',
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'you',
    'are', 'was', 'were', 'have', 'has', 'had', 'how', 'why', 'what',
    'when', 'where', 'who', 'into', 'out', 'off', 'over', 'under',
    'about', 'after', 'before', 'just', 'only', 'best', 'top', 'vs',
    'ep', 'part', 'parte', 'cap', 'capitulo', 'capítulo', 'episodio',
    'live', 'vivo', 'directo', 'clip', 'trailer', 'shorts', 'youtube',
    'feat', 'ft', 'hour', 'hours', 'hora', 'horas', 'min', 'mins',
    'minutes', 'minutos', 'loop', 'perfect'
]);

const SIMPLE_THUMB_WEAK_VERBS = new Set([
    'probando', 'haciendo', 'jugando', 'viendo', 'reaccionando',
    'intentando', 'usando', 'explicando',
    'trying', 'making', 'playing', 'watching', 'reacting',
    'using', 'getting', 'going', 'building'
]);

function srgbChannelToLinear(c) {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function pickContrastingTextColor(hexColor) {
    const raw = String(hexColor || '').trim().replace(/^#/, '');
    let hex = raw;
    if (hex.length === 3) {
        hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    if (!/^[0-9a-f]{6}$/i.test(hex)) return '#ffffff';
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const lum = 0.2126 * srgbChannelToLinear(r) + 0.7152 * srgbChannelToLinear(g) + 0.0722 * srgbChannelToLinear(b);
    const contrastWhite = 1.05 / (lum + 0.05);
    const contrastBlack = (lum + 0.05) / 0.0556;
    return contrastBlack > contrastWhite ? '#111111' : '#ffffff';
}

function pickSimpleThumbColors(videoId) {
    const s = String(videoId || '');
    let hash = 2166136261;
    for (let i = 0; i < s.length; i++) {
        hash ^= s.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash >>> 0) % SIMPLE_THUMB_PALETTE.length;
    const background = SIMPLE_THUMB_PALETTE[idx];
    return {
        background,
        color: pickContrastingTextColor(background)
    };
}

function extractDescriptiveWord(rawTitle) {
    const cleaned = String(rawTitle || '')
        .replace(/https?:\/\/\S+/gi, ' ')
        .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
        .trim();
    const words = cleaned.match(/\p{L}[\p{L}\p{N}]*/gu) || [];
    let firstNonStop = '';
    let firstShort = '';
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const lower = w.toLocaleLowerCase();
        if (!firstShort && w.length >= 2) firstShort = w;
        if (w.length < 3 || SIMPLE_THUMB_STOPWORDS.has(lower)) continue;
        if (!firstNonStop) firstNonStop = w;
        if (SIMPLE_THUMB_WEAK_VERBS.has(lower)) continue;
        return w.slice(0, 14).toLocaleUpperCase();
    }
    const fallback = firstNonStop || firstShort || 'VIDEO';
    return fallback.slice(0, 14).toLocaleUpperCase();
}

function extractVideoTitleFromThumbnail(img, branding) {
    const brandTitle = String(branding?.title || '').trim();
    if (brandTitle) return brandTitle;
    try {
        const card = img?.closest?.(DEARROW_CARD_SELECTOR);
        const titleEl = card?.querySelector?.('#video-title, yt-formatted-string#video-title, h3, .yt-lockup-metadata-view-model__title, a.yt-lockup-metadata-view-model__title, .shortsLockupViewModelHostMetadataTitle, span.yt-core-attributed-string[role="text"]');
        const cardText = String(titleEl?.getAttribute?.('title') || titleEl?.textContent || '').trim();
        if (cardText) return cardText;
        const fallbackTitleEl = card?.querySelector?.('[title]');
        const fallbackText = String(fallbackTitleEl?.getAttribute?.('title') || fallbackTitleEl?.textContent || '').trim();
        if (fallbackText) return fallbackText;
    } catch {}
    try {
        const link = img?.closest?.('a[href]');
        const linkText = String(link?.getAttribute?.('title') || link?.getAttribute?.('aria-label') || '').trim();
        if (linkText) return linkText;
    } catch {}
    return String(img?.alt || img?.getAttribute?.('alt') || '').trim();
}

function injectDearrowStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || typeof doc.createElement !== 'function') return false;
    const css = `
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) ytd-thumbnail,
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) yt-thumbnail-view-model,
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) ytd-playlist-thumbnail,
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) yt-collection-thumbnail-view-model {
            background-color: #000000 !important;
        }
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) ytd-thumbnail img:not(.supratube-dearrow-overlay):not([data-st-dearrow-reveal="1"]),
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) yt-thumbnail-view-model img:not(.supratube-dearrow-overlay):not([data-st-dearrow-reveal="1"]),
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) ytd-playlist-thumbnail img:not(.supratube-dearrow-overlay):not([data-st-dearrow-reveal="1"]),
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) yt-collection-thumbnail-view-model img:not(.supratube-dearrow-overlay):not([data-st-dearrow-reveal="1"]),
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) a#thumbnail img:not(.supratube-dearrow-overlay):not([data-st-dearrow-reveal="1"]),
        html[data-supratube-dearrow="1"]:not([data-supratube-dearrow-peek="1"]) a.yt-lockup-view-model__content-image img:not(.supratube-dearrow-overlay):not([data-st-dearrow-reveal="1"]) {
            opacity: 0 !important;
            visibility: hidden !important;
        }
        .supratube-dearrow-host {
            position: relative;
        }
        img.supratube-dearrow-overlay {
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
            pointer-events: none !important;
            z-index: 2 !important;
            border-radius: inherit !important;
            opacity: 0;
            visibility: visible;
        }
        img.supratube-dearrow-overlay[data-st-dearrow-ready="1"] {
            opacity: 1;
        }
        .supratube-dearrow-simple {
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            padding: 8% !important;
            box-sizing: border-box !important;
            pointer-events: none !important;
            z-index: 2 !important;
            border-radius: inherit !important;
            overflow: hidden !important;
            container-type: size;
            opacity: 1;
            visibility: visible;
        }
        .supratube-dearrow-simple-word {
            font-family: "YouTube Sans", "Roboto", "Segoe UI", system-ui, sans-serif !important;
            font-weight: 900 !important;
            line-height: 1 !important;
            letter-spacing: -0.02em !important;
            white-space: nowrap !important;
            text-align: center !important;
            user-select: none !important;
        }
        html[data-supratube-dearrow-peek="1"] img.supratube-dearrow-overlay,
        html[data-supratube-dearrow-peek="1"] .supratube-dearrow-simple {
            opacity: 0 !important;
            visibility: hidden !important;
        }
    `;
    const existing = doc.getElementById?.(DEARROW_CSS_ID);
    if (existing) {
        const curText = String(existing.textContent || '');
        if (!curText.includes('data-supratube-dearrow="1"') || !curText.includes('.supratube-dearrow-simple')) {
            existing.textContent = css;
        }
        _dearrowCssInjected = true;
        return false;
    }
    const target = doc.head || doc.documentElement;
    if (!target) return false;
    const style = doc.createElement('style');
    style.id = DEARROW_CSS_ID;
    style.textContent = css;
    target.appendChild?.(style);
    _dearrowCssInjected = true;
    return true;
}
const DEARROW_THUMB_ID_RE = /\/vi(?:_webp)?\/([A-Za-z0-9_-]{11})\//;
const DEARROW_TITLE_LEAD_RE = /^>\s*/;

function parseSponsorSegments(rawText, videoId) {
    try {
        const data = JSON.parse(rawText);
        let segs = [];
        if (Array.isArray(data) && data[0]?.segments) {
            const match = data.find(d => d.videoID === videoId);
            segs = match?.segments || [];
        } else if (Array.isArray(data) && data[0]?.segment) {
            segs = data;
        }
        const normalized = [];
        for (let i = 0; i < segs.length; i++) {
            const s = segs[i];
            if (!Array.isArray(s?.segment) || s.segment.length < 2) continue;
            const start = Number(s.segment[0]);
            const end = Number(s.segment[1]);
            if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
            const rawCat = s.category ? String(s.category) : 'sponsor';
            if (!SPONSOR_CATEGORY_SET.has(rawCat)) continue;
            normalized.push({
                start,
                end,
                cat: rawCat,
                actionType: s.actionType || 'skip',
                uuid: s.UUID || `${start}-${end}`
            });
        }
        normalized.sort((a, b) => a.start - b.start);

        const merged = [];
        for (let i = 0; i < normalized.length; i++) {
            const cur = normalized[i];
            if (cur.actionType === 'skip') {
                let prevSkipIdx = -1;
                for (let j = merged.length - 1; j >= 0; j--) {
                    if (merged[j].actionType === 'skip') {
                        prevSkipIdx = j;
                        break;
                    }
                }
                if (prevSkipIdx >= 0 && cur.start <= merged[prevSkipIdx].end) {
                    merged[prevSkipIdx].end = Math.max(merged[prevSkipIdx].end, cur.end);
                    continue;
                }
            }
            merged.push(cur);
        }
        return merged;
    } catch {
        return [];
    }
}

function computeSegmentLayout(seg, duration) {
    const dur = Number(duration) || 0;
    if (!dur || dur <= 0) return null;
    const start = Math.max(0, Math.min(dur, Number(seg.start) || 0));
    const end = Math.max(start, Math.min(dur, Number(seg.end) || 0));
    if (end <= start) return null;
    return {
        leftPct: (start / dur) * 100,
        widthPct: ((end - start) / dur) * 100,
        color: SPONSOR_COLORS[seg.cat] || '#00d400'
    };
}

function findSegmentToActOn(segments, currentTime, state) {
    if (!Array.isArray(segments) || !segments.length) return null;
    let activeSkipMatch = null;
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.actionType === 'skip' && currentTime >= seg.start && currentTime < seg.end - 0.5) {
            activeSkipMatch = seg;
            break;
        }
    }
    if (!activeSkipMatch) {
        state.lastSkippedUuid = null;
        return null;
    }
    if (state.lastSkippedUuid === activeSkipMatch.uuid) {
        return null;
    }
    return activeSkipMatch;
}

async function sha256Prefix(str) {
    try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str)));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 4);
    } catch {
        return null;
    }
}

async function fetchSponsorSegments(videoId, cacheMap = new Map()) {
    if (!videoId) return [];
    const cached = cacheMap.get(videoId);
    if (cached && Date.now() - cached.ts < CFG.sbCacheTTL) {
        return cached.segs;
    }

    const cats = `categories=${encodeURIComponent(JSON.stringify(SPONSOR_CATEGORIES))}`;
    const acts = `actionTypes=${encodeURIComponent(JSON.stringify(SPONSOR_ACTION_TYPES))}`;
    const prefix = await sha256Prefix(videoId);
    const urls = prefix
        ? [`${CFG.sbApi}/${prefix}?${cats}&${acts}`, `${CFG.sbApi}?videoID=${encodeURIComponent(videoId)}&${cats}&${acts}`]
        : [`${CFG.sbApi}?videoID=${encodeURIComponent(videoId)}&${cats}&${acts}`];

    for (let i = 0; i < urls.length; i++) {
        try {
            const res = await gmRequest(urls[i], { anonymous: true, timeout: 8000 });
            if (res.status === 200) {
                const segs = parseSponsorSegments(res.text, videoId);
                cacheMap.set(videoId, { ts: Date.now(), segs });
                return segs;
            }
            if (res.status === 404) {
                cacheMap.set(videoId, { ts: Date.now(), segs: [] });
                return [];
            }
        } catch {}
    }
    return [];
}

let _sbBarCssInjected = false;

function injectSponsorBarStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (_sbBarCssInjected || !doc || doc.getElementById?.('supratube-sb-css') || doc.documentElement?.dataset?.supratubeSbCss === '1') return;
    const css = `
        #supratube-sb-track {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            margin: 0;
            padding: 0;
            list-style: none;
            overflow: visible;
            pointer-events: none;
            z-index: 42;
            transform: scaleY(0.6);
            transform-origin: center;
            transition: transform 0.1s cubic-bezier(0, 0, 0.2, 1);
        }
        .ytp-big-mode #supratube-sb-track {
            transform: scaleY(0.625);
        }
        .ytp-delhi-modern #supratube-sb-track {
            transform: scaleY(0.667);
        }
        .ytp-progress-bar:hover #supratube-sb-track,
        .ytp-progress-bar-container:hover #supratube-sb-track,
        .ytp-drag #supratube-sb-track {
            transform: scaleY(1);
        }
        .progress-bar-line #supratube-sb-track,
        .advancement-bar-line #supratube-sb-track {
            transform: none;
        }
        .supratube-sb-segment {
            position: absolute;
            top: 0;
            bottom: 0;
            height: 100%;
            min-width: 1px;
            opacity: 0.85;
            pointer-events: none;
        }
    `;
    try {
        if (typeof GM_addStyle === 'function') {
            GM_addStyle(css);
            _sbBarCssInjected = true;
            if (doc.documentElement?.dataset) doc.documentElement.dataset.supratubeSbCss = '1';
            return;
        }
    } catch {}
    const target = doc.head || doc.documentElement;
    if (!target) return;
    const style = doc.createElement('style');
    style.id = 'supratube-sb-css';
    style.textContent = css;
    target.appendChild(style);
    _sbBarCssInjected = true;
    if (doc.documentElement?.dataset) doc.documentElement.dataset.supratubeSbCss = '1';
}

function renderGreenProgressBar(segments, duration, doc = typeof document !== 'undefined' ? document : null, enabled = true) {
    if (!doc) return;
    const existing = doc.getElementById('supratube-sb-track');
    if (!enabled || !duration || duration <= 0 || !Array.isArray(segments) || !segments.length) {
        if (existing) existing.remove();
        return;
    }

    injectSponsorBarStyles(doc);
    const bar =
        doc.querySelector('#movie_player .ytp-progress-bar') ||
        doc.querySelector('.ytp-progress-bar') ||
        doc.querySelector('.progress-bar-line') ||
        doc.querySelector('.advancement-bar-line');
    if (!bar) return;

    const track = existing || doc.createElement('ul');
    track.id = 'supratube-sb-track';
    track.setAttribute('aria-hidden', 'true');
    if (track.parentElement !== bar) {
        try {
            const pos = typeof getComputedStyle === 'function' ? getComputedStyle(bar).position : '';
            if (pos === 'static') bar.style.position = 'relative';
        } catch {}
        bar.appendChild(track);
    }

    const frag = doc.createDocumentFragment();
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const layout = computeSegmentLayout(seg, duration);
        if (!layout) continue;
        const li = doc.createElement('li');
        li.className = 'supratube-sb-segment';
        li.style.left = `${layout.leftPct}%`;
        li.style.width = `${layout.widthPct}%`;
        li.style.backgroundColor = layout.color;
        li.title = `${seg.cat} (${Math.round(seg.start)}s-${Math.round(seg.end)}s)`;
        frag.appendChild(li);
    }
    track.replaceChildren(frag);
}

function tickSponsorBlock({ video, segments, state, enabled }) {
    if (!video || !state) return;
    if (!enabled) {
        if (state.mutedSegUuid) {
            video.muted = false;
            video.volume = state.prevVolume;
            state.mutedSegUuid = null;
        }
        return;
    }
    if (video.paused || !Array.isArray(segments) || !segments.length) return;
    const t = video.currentTime;

    const muteSeg = segments.find(s => s.actionType === 'mute' && t >= s.start && t < s.end - 0.1);
    if (muteSeg) {
        if (state.mutedSegUuid !== muteSeg.uuid) {
            state.mutedSegUuid = muteSeg.uuid;
            state.prevVolume = typeof video.volume === 'number' ? video.volume : 1;
            video.muted = true;
        }
    } else if (state.mutedSegUuid) {
        video.muted = false;
        video.volume = state.prevVolume;
        state.mutedSegUuid = null;
    }

    const skipSeg = findSegmentToActOn(segments, t, state);
    if (skipSeg) {
        state.lastSkippedUuid = skipSeg.uuid;
        const dur = Number(video.duration);
        const targetTime = Number.isFinite(dur) && dur > 0 && skipSeg.end >= dur - 0.15
            ? Math.max(0, dur - 0.15)
            : skipSeg.end;
        video.currentTime = targetTime;
    }
}

function parseDearrowEntry(entry) {
    const empty = { title: null, thumbnailTime: null, keepOriginal: false };
    if (!entry || typeof entry !== 'object') return empty;

    let title = null;
    if (Array.isArray(entry.titles)) {
        for (let i = 0; i < entry.titles.length; i++) {
            const t = entry.titles[i];
            if (!t || typeof t !== 'object' || t.original === true) continue;
            const locked = t.locked === true;
            const votes = Number(t.votes ?? 0);
            if (!locked && votes < 0) continue;
            const text = String(t.title || '').replace(DEARROW_TITLE_LEAD_RE, '').trim();
            if (text) {
                title = text;
                break;
            }
        }
    }

    let thumbnailTime = null;
    let hasOriginalVote = false;
    if (Array.isArray(entry.thumbnails)) {
        for (let i = 0; i < entry.thumbnails.length; i++) {
            const th = entry.thumbnails[i];
            if (!th || typeof th !== 'object') continue;
            const locked = th.locked === true;
            const votes = Number(th.votes ?? 0);
            if (th.original === true) {
                if (locked || votes >= 0) hasOriginalVote = true;
                continue;
            }
            if (!locked && votes < 0) continue;
            const ts = Number(th.timestamp);
            if (Number.isFinite(ts) && ts >= 0) {
                thumbnailTime = ts;
                break;
            }
        }
    }

    return { title, thumbnailTime, keepOriginal: thumbnailTime === null && hasOriginalVote };
}

function parseDearrowBranding(rawText, videoId) {
    const empty = { title: null, thumbnailTime: null, keepOriginal: false };
    if (!rawText || !videoId) return empty;
    try {
        const data = JSON.parse(rawText);
        if (!data || typeof data !== 'object' || Array.isArray(data)) return empty;
        return parseDearrowEntry(data[videoId]);
    } catch {
        return empty;
    }
}

function isEditableEventTarget(target) {
    if (!target || typeof target !== 'object') return false;
    const tag = String(target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable === true) return true;
    try {
        if (target.closest?.('[contenteditable="true"]')) return true;
    } catch {}
    return false;
}

function isDearrowToggleShortcut(ev) {
    if (!ev || ev.repeat) return false;
    if (!ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey) return false;
    if (ev.code === 'KeyQ') return true;
    return String(ev.key || '').toLowerCase() === 'q';
}

function buildDearrowThumbnailUrl(videoId, timestamp) {
    const vid = String(videoId || '').trim();
    if (!vid) return '';
    if (timestamp === null || timestamp === undefined || timestamp === '') {
        return `${CFG.dearrowThumbApi}?videoID=${encodeURIComponent(vid)}`;
    }
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || ts < 0) return '';
    return `${CFG.dearrowThumbApi}?videoID=${encodeURIComponent(vid)}&time=${encodeURIComponent(String(ts))}`;
}

function extractVideoIdFromThumbnail(img) {
    if (!img) return '';
    if (img.classList?.contains?.('supratube-dearrow-overlay')) return '';
    if (img.closest?.('#movie_player, #shorts-player, ytd-moving-thumbnail-renderer')) return '';
    if (img.closest?.('yt-avatar-shape, yt-decorated-avatar-view-model, #avatar, ytd-channel-name, [class*="Avatar" i], [class*="avatar" i]')) return '';
    const origOrSrc = String(img.dataset?.stDearrowOrigSrc || img.getAttribute?.('src') || img.src || '');
    if (origOrSrc.includes('yt3.ggpht.com')) return '';

    const link = img.closest?.('a[href]');
    const href = link?.getAttribute?.('href') || link?.href || '';
    if (href) {
        const fromHref = getVideoId(href.startsWith('http') ? href : `https://www.youtube.com${href.startsWith('/') ? '' : '/'}${href}`);
        if (fromHref) return fromHref;
    }

    const card = img.closest?.(DEARROW_CARD_SELECTOR);
    const cardLink = card?.querySelector?.('a[href*="/watch?v="], a[href*="/shorts/"]');
    const cardHref = cardLink?.getAttribute?.('href') || cardLink?.href || '';
    if (cardHref) {
        const fromCard = getVideoId(cardHref.startsWith('http') ? cardHref : `https://www.youtube.com${cardHref.startsWith('/') ? '' : '/'}${cardHref}`);
        if (fromCard) return fromCard;
    }

    const match = origOrSrc.match(DEARROW_THUMB_ID_RE);
    return match ? match[1] : '';
}

function createDearrowController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    requestFn = gmRequest
} = {}) {
    const cache = new Map();
    const pending = new Set();
    const visibleQueue = [];
    const nearQueue = [];
    const queuedVisible = new Set();
    const queuedNear = new Set();
    const prefixInFlight = new Map();
    const boundErrorEls = typeof WeakSet === 'function' ? new WeakSet() : null;
    let running = 0;
    let activeEnabled = false;
    let shiftPeekEnabled = true;
    let simpleFallbackEnabled = true;
    let peeking = false;
    let lastHandledKeyEv = null;
    let listenersBound = false;
    let domObserver = null;
    let rescanTimer = null;
    let destroyed = false;

    const setPeekMode = nextPeek => {
        const target = Boolean(nextPeek);
        if (target === peeking) return;
        peeking = target;
        try {
            const ds = doc?.documentElement?.dataset;
            if (ds) {
                if (peeking) ds.supratubeDearrowPeek = '1';
                else delete ds.supratubeDearrowPeek;
            }
        } catch {}
        if (!doc?.querySelectorAll) return;
        if (peeking) {
            const applied = doc.querySelectorAll('img[data-st-dearrow-applied="1"]') || [];
            for (let i = 0; i < applied.length; i++) {
                const img = applied[i];
                if (!img || img.dataset?.stDearrowMode === 'overlay' || img.dataset?.stDearrowMode === 'simple') continue;
                const orig = img.dataset?.stDearrowOrigSrc || '';
                if (orig) img.src = orig;
                if (img.dataset) img.dataset.stDearrowPeeking = '1';
            }
        } else {
            const peeked = doc.querySelectorAll('img[data-st-dearrow-peeking="1"]') || [];
            for (let i = 0; i < peeked.length; i++) {
                const img = peeked[i];
                if (!img) continue;
                if (
                    img.dataset?.stDearrowMode !== 'overlay' &&
                    img.dataset?.stDearrowMode !== 'simple' &&
                    activeEnabled &&
                    img.dataset?.stDearrowApplied === '1' &&
                    img.dataset?.stDearrowUrl &&
                    img.dataset?.stDearrowFailed !== '1'
                ) {
                    img.src = img.dataset.stDearrowUrl;
                }
                if (img.dataset) delete img.dataset.stDearrowPeeking;
            }
        }
    };

    const onKeyDown = ev => {
        if (destroyed || !activeEnabled || !shiftPeekEnabled) return;
        if (ev && ev === lastHandledKeyEv) return;
        if (!isDearrowToggleShortcut(ev)) return;
        const target = (ev?.target === doc || ev?.target === win) ? doc?.activeElement : ev?.target;
        if (isEditableEventTarget(target)) return;
        lastHandledKeyEv = ev;
        try { ev.preventDefault?.(); } catch {}
        try { ev.stopPropagation?.(); } catch {}
        setPeekMode(!peeking);
    };

    const onScroll = () => {
        if (!destroyed && activeEnabled) scheduleRescan(80);
    };

    const bindListeners = () => {
        if (listenersBound) return;
        listenersBound = true;
        try { win?.addEventListener?.('keydown', onKeyDown, true); } catch {}
        try { win?.addEventListener?.('scroll', onScroll, { passive: true }); } catch {}
        if (doc && doc !== win) {
            try { doc.addEventListener?.('keydown', onKeyDown, true); } catch {}
        }
    };

    const unbindListeners = () => {
        if (!listenersBound) return;
        listenersBound = false;
        try { win?.removeEventListener?.('keydown', onKeyDown, true); } catch {}
        try { win?.removeEventListener?.('scroll', onScroll); } catch {}
        if (doc && doc !== win) {
            try { doc.removeEventListener?.('keydown', onKeyDown, true); } catch {}
        }
    };

    const clearRescanTimer = () => {
        if (!rescanTimer) return;
        const clearT = typeof win?.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;
        try { clearT(rescanTimer); } catch {}
        rescanTimer = null;
    };

    const setCacheEntry = (vid, branding) => {
        if (cache.size >= DEARROWS_MAX_CACHE && !cache.has(vid)) {
            const firstKey = cache.keys().next().value;
            if (firstKey !== undefined) cache.delete(firstKey);
        }
        cache.set(vid, { ts: Date.now(), branding });
    };

    const getCacheEntry = vid => {
        const item = cache.get(vid);
        if (!item) return null;
        if (Date.now() - item.ts >= (CFG.dearrowCacheTTL || 30 * 60 * 1000)) {
            cache.delete(vid);
            return null;
        }
        return item.branding;
    };

    const scheduleRescan = (delayMs = 150) => {
        if (destroyed || !activeEnabled || rescanTimer) return;
        const setT = typeof win?.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
        rescanTimer = setT(() => {
            rescanTimer = null;
            if (!destroyed && activeEnabled) scan();
        }, delayMs);
        if (typeof rescanTimer?.unref === 'function') rescanTimer.unref();
    };

    const startObserver = () => {
        if (domObserver || typeof MutationObserver !== 'function') return;
        const root = doc?.body || doc?.documentElement;
        if (!root) return;
        try {
            domObserver = new MutationObserver(mutations => {
                if (destroyed || !activeEnabled) return;
                for (let i = 0; i < mutations.length; i++) {
                    const added = mutations[i].addedNodes;
                    if (!added || !added.length) continue;
                    for (let j = 0; j < added.length; j++) {
                        if (added[j]?.nodeType === 1) {
                            scheduleRescan(60);
                            return;
                        }
                    }
                }
            });
            domObserver.observe(root, { childList: true, subtree: true });
        } catch {
            domObserver = null;
        }
    };

    const stopObserver = () => {
        if (!domObserver) return;
        try { domObserver.disconnect?.(); } catch {}
        domObserver = null;
    };

    const ensureHostPositioning = host => {
        let hostPos = '';
        try {
            if (typeof win?.getComputedStyle === 'function') {
                hostPos = String(win.getComputedStyle(host)?.position || '').toLowerCase();
            }
        } catch {}
        if (!hostPos || hostPos === 'static') {
            try { host.classList?.add?.('supratube-dearrow-host'); } catch {}
        }
    };

    const resolveOverlayHost = img => {
        let host = img?.parentElement || null;
        if (!host) return null;
        const tag = String(host.tagName || '').toUpperCase();
        let isInline = tag === 'YT-IMAGE';
        if (!isInline) {
            try {
                if (typeof win?.getComputedStyle === 'function') {
                    isInline = String(win.getComputedStyle(host)?.display || '').toLowerCase() === 'inline';
                }
            } catch {}
        }
        if (isInline && host.parentElement && typeof host.parentElement.appendChild === 'function') {
            host = host.parentElement;
        }
        return host;
    };

    const attachOverlayToHost = (host, overlay, img) => {
        const imgParent = img?.parentElement;
        if (host !== imgParent && imgParent?.parentElement === host && typeof host.insertBefore === 'function') {
            host.insertBefore(overlay, imgParent.nextSibling || null);
            return;
        }
        host.appendChild(overlay);
    };

    const mountSimpleOverlay = (img, vid, branding) => {
        if (!simpleFallbackEnabled) return false;
        const host = resolveOverlayHost(img);
        if (!host || typeof doc?.createElement !== 'function' || typeof host.appendChild !== 'function') {
            return false;
        }
        injectDearrowStyles(doc);
        ensureHostPositioning(host);
        const word = extractDescriptiveWord(extractVideoTitleFromThumbnail(img, branding));
        const { background, color } = pickSimpleThumbColors(vid);
        const existing = host.querySelector?.('.supratube-dearrow-simple') || null;
        if (existing && existing.dataset?.stDearrowVid === vid && existing.dataset?.stDearrowWord === word) {
            return true;
        }
        const prevAny = host.querySelector?.('.supratube-dearrow-overlay') || host.querySelector?.('img.supratube-dearrow-overlay') || null;
        if (prevAny) {
            try { prevAny.remove?.(); } catch {}
        }
        const card = doc.createElement('div');
        card.className = 'supratube-dearrow-overlay supratube-dearrow-simple';
        card.setAttribute?.('aria-hidden', 'true');
        if (card.style) {
            card.style.backgroundColor = background;
            card.style.color = color;
        }
        if (card.dataset) {
            card.dataset.stDearrowVid = vid;
            card.dataset.stDearrowWord = word;
            card.dataset.stDearrowReady = '1';
        }
        const span = doc.createElement('span');
        span.className = 'supratube-dearrow-simple-word';
        span.textContent = word;
        const cqw = Math.min(26, Math.max(10, Math.round((78 / (Math.max(3, word.length) * 0.68)) * 10) / 10));
        if (span.style) {
            span.style.fontSize = `min(${cqw}cqw, 36cqh)`;
        }
        card.appendChild?.(span);
        attachOverlayToHost(host, card, img);
        if (img.dataset) {
            img.dataset.stDearrowVid = vid;
            img.dataset.stDearrowMode = 'simple';
            img.dataset.stDearrowApplied = '1';
            delete img.dataset.stDearrowUrl;
            delete img.dataset.stDearrowReveal;
        }
        return true;
    };

    const removeSimpleOverlays = () => {
        if (!doc?.querySelectorAll) return 0;
        let removed = 0;
        const simples = doc.querySelectorAll('.supratube-dearrow-simple') || [];
        for (let i = 0; i < simples.length; i++) {
            try { simples[i]?.remove?.(); } catch {}
            removed++;
        }
        const applied = doc.querySelectorAll('img[data-st-dearrow-applied="1"]') || [];
        for (let i = 0; i < applied.length; i++) {
            const img = applied[i];
            if (!img || img.dataset?.stDearrowMode !== 'simple') continue;
            if (img.dataset) {
                delete img.dataset.stDearrowApplied;
                delete img.dataset.stDearrowMode;
                delete img.dataset.stDearrowFailed;
                if (activeEnabled) img.dataset.stDearrowReveal = '1';
            }
        }
        return removed;
    };

    const applyToImg = (img, vid, branding) => {
        if (!img || !branding) return;
        if (branding.noDearrowThumb === true) {
            if (simpleFallbackEnabled) {
                mountSimpleOverlay(img, vid, branding);
            } else if (img.dataset) {
                img.dataset.stDearrowReveal = '1';
            }
            return;
        }
        if (branding.keepOriginal === true) {
            if (img.dataset) img.dataset.stDearrowReveal = '1';
            return;
        }
        const targetUrl = buildDearrowThumbnailUrl(vid, branding.thumbnailTime);
        if (!targetUrl) return;
        if (img.dataset?.stDearrowFailed === '1' && img.dataset?.stDearrowVid === vid) return;
        const currentSrc = String(img.getAttribute?.('src') || img.src || '');
        const host = resolveOverlayHost(img);
        const canMountOverlay = Boolean(host && typeof doc?.createElement === 'function' && typeof host.appendChild === 'function');
        const isThumbWrapper = Boolean(canMountOverlay && img.closest?.(DEARROW_THUMB_WRAPPER_SELECTOR));
        if (!currentSrc && !isThumbWrapper) return;

        if (canMountOverlay) {
            injectDearrowStyles(doc);
            ensureHostPositioning(host);
            if (img.dataset) delete img.dataset.stDearrowReveal;
            const existingOverlay = host.querySelector?.('img.supratube-dearrow-overlay') || null;
            if (
                existingOverlay &&
                existingOverlay.dataset?.stDearrowVid === vid &&
                existingOverlay.dataset?.stDearrowUrl === targetUrl
            ) {
                return;
            }
            if (existingOverlay) {
                try { existingOverlay.remove?.(); } catch {}
            }
            const overlay = doc.createElement('img');
            overlay.className = 'supratube-dearrow-overlay';
            overlay.alt = '';
            overlay.setAttribute?.('aria-hidden', 'true');
            overlay.decoding = 'async';
            if (overlay.dataset) {
                overlay.dataset.stDearrowVid = vid;
                overlay.dataset.stDearrowUrl = targetUrl;
                overlay.dataset.stDearrowReady = '0';
            }
            if (typeof overlay.addEventListener === 'function') {
                overlay.addEventListener('load', () => {
                    if (overlay.dataset) overlay.dataset.stDearrowReady = '1';
                }, { passive: true });
                overlay.addEventListener('error', () => {
                    try { overlay.remove?.(); } catch {}
                    if (img.dataset) {
                        delete img.dataset.stDearrowApplied;
                        delete img.dataset.stDearrowMode;
                        delete img.dataset.stDearrowUrl;
                        img.dataset.stDearrowFailed = '1';
                    }
                    const fallbackBranding = {
                        title: branding.title ?? null,
                        thumbnailTime: null,
                        keepOriginal: false,
                        noDearrowThumb: true
                    };
                    setCacheEntry(vid, fallbackBranding);
                    if (!destroyed && activeEnabled && simpleFallbackEnabled) {
                        mountSimpleOverlay(img, vid, fallbackBranding);
                    } else if (img.dataset) {
                        img.dataset.stDearrowReveal = '1';
                    }
                }, { passive: true });
            }
            overlay.src = targetUrl;
            if (overlay.complete && Number(overlay.naturalWidth) > 0 && overlay.dataset) {
                overlay.dataset.stDearrowReady = '1';
            }
            attachOverlayToHost(host, overlay, img);
            if (img.dataset) {
                img.dataset.stDearrowVid = vid;
                img.dataset.stDearrowUrl = targetUrl;
                img.dataset.stDearrowMode = 'overlay';
                img.dataset.stDearrowApplied = '1';
            }
            return;
        }

        if (!currentSrc.includes('dearrow-thumb.ajay.app') && img.dataset) {
            img.dataset.stDearrowOrigSrc = currentSrc;
        }
        const origSrc = img.dataset?.stDearrowOrigSrc || currentSrc;
        if (!origSrc || origSrc.includes('dearrow-thumb.ajay.app')) return;
        if (img.dataset) {
            img.dataset.stDearrowVid = vid;
            img.dataset.stDearrowUrl = targetUrl;
            img.dataset.stDearrowMode = 'src';
            img.dataset.stDearrowApplied = '1';
        }
        if (boundErrorEls && !boundErrorEls.has(img) && typeof img.addEventListener === 'function') {
            boundErrorEls.add(img);
            img.addEventListener('error', () => {
                const orig = img.dataset?.stDearrowOrigSrc || '';
                if (orig && img.src !== orig) {
                    img.src = orig;
                }
                if (img.dataset) {
                    delete img.dataset.stDearrowApplied;
                    delete img.dataset.stDearrowMode;
                    delete img.dataset.stDearrowPeeking;
                    delete img.dataset.stDearrowUrl;
                    img.dataset.stDearrowFailed = '1';
                }
            }, { passive: true });
        }
        if (peeking) {
            if (img.dataset) img.dataset.stDearrowPeeking = '1';
            return;
        }
        if (currentSrc === targetUrl) return;
        img.src = targetUrl;
    };

    const clearQueues = () => {
        visibleQueue.length = 0;
        nearQueue.length = 0;
        queuedVisible.clear();
        queuedNear.clear();
    };

    const enqueueVideo = (vid, highPriority) => {
        if (!vid || pending.has(vid)) return;
        if (highPriority) {
            if (queuedVisible.has(vid)) return;
            if (queuedNear.has(vid)) {
                queuedNear.delete(vid);
                const idx = nearQueue.indexOf(vid);
                if (idx >= 0) nearQueue.splice(idx, 1);
            }
            queuedVisible.add(vid);
            visibleQueue.push(vid);
            return;
        }
        if (queuedVisible.has(vid) || queuedNear.has(vid)) return;
        queuedNear.add(vid);
        nearQueue.push(vid);
    };

    const requestBrandingByPrefix = prefix => {
        if (prefixInFlight.has(prefix)) return prefixInFlight.get(prefix);
        const p = Promise.resolve(requestFn(`${CFG.dearrowBrandingApi}/${prefix}`, { anonymous: true, timeout: 8000 }))
            .then(res => {
                if (res?.status === 200 && res.text) {
                    let parsed = null;
                    try { parsed = JSON.parse(res.text); } catch {}
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        const keys = Object.keys(parsed);
                        for (let i = 0; i < keys.length; i++) {
                            const k = keys[i];
                            setCacheEntry(k, parseDearrowEntry(parsed[k]));
                        }
                    }
                    return 'ok';
                }
                if (res?.status === 404) return 'not_found';
                return 'retry';
            })
            .catch(() => 'fallback')
            .finally(() => {
                prefixInFlight.delete(prefix);
            });
        prefixInFlight.set(prefix, p);
        return p;
    };

    const fetchBranding = async vid => {
        const prefix = await sha256Prefix(vid);
        if (!prefix || destroyed) {
            pending.delete(vid);
            return;
        }
        let found = getCacheEntry(vid) || { title: null, thumbnailTime: null, keepOriginal: false };
        let gotUseful = false;
        try {
            if (getCacheEntry(vid)) {
                gotUseful = !found.keepOriginal;
            } else {
                const outcome = await requestBrandingByPrefix(prefix);
                const cachedNow = getCacheEntry(vid);
                if (cachedNow) {
                    found = cachedNow;
                    gotUseful = !found.keepOriginal;
                } else if (outcome === 'ok' || outcome === 'not_found' || outcome === 'fallback') {
                    setCacheEntry(vid, found);
                    gotUseful = true;
                }
            }
        } catch {
            // Try DeArrow no-time thumbnail or simple fallback instead of leaving card black forever.
            setCacheEntry(vid, found);
            gotUseful = true;
        } finally {
            pending.delete(vid);
            if (gotUseful) scheduleRescan(40);
        }
    };

    const pump = () => {
        while (!destroyed && activeEnabled && running < DEARROWS_MAX_CONCURRENT && (visibleQueue.length > 0 || nearQueue.length > 0)) {
            const fromVis = visibleQueue.length > 0;
            const vid = fromVis ? visibleQueue.shift() : nearQueue.shift();
            if (fromVis) queuedVisible.delete(vid);
            else queuedNear.delete(vid);
            if (pending.has(vid) || getCacheEntry(vid)) continue;
            pending.add(vid);
            running++;
            Promise.resolve(fetchBranding(vid)).finally(() => {
                running--;
                pump();
            });
        }
    };

    const restoreAll = () => {
        try {
            if (doc?.documentElement?.dataset) {
                delete doc.documentElement.dataset.supratubeDearrowPeek;
            }
        } catch {}
        if (!doc?.querySelectorAll) return 0;
        let restored = 0;
        const overlays = doc.querySelectorAll('.supratube-dearrow-overlay') || [];
        for (let i = 0; i < overlays.length; i++) {
            try { overlays[i]?.remove?.(); } catch {}
        }
        const hosts = doc.querySelectorAll('.supratube-dearrow-host') || [];
        for (let i = 0; i < hosts.length; i++) {
            try { hosts[i]?.classList?.remove?.('supratube-dearrow-host'); } catch {}
        }
        const applied = doc.querySelectorAll('img[data-st-dearrow-applied="1"]') || [];
        for (let i = 0; i < applied.length; i++) {
            const img = applied[i];
            if (!img) continue;
            if (img.dataset?.stDearrowMode !== 'overlay' && img.dataset?.stDearrowMode !== 'simple') {
                const orig = img.dataset?.stDearrowOrigSrc || '';
                if (orig) img.src = orig;
            }
            if (img.dataset) {
                delete img.dataset.stDearrowApplied;
                delete img.dataset.stDearrowMode;
                delete img.dataset.stDearrowPeeking;
                delete img.dataset.stDearrowUrl;
                delete img.dataset.stDearrowVid;
                delete img.dataset.stDearrowOrigSrc;
                delete img.dataset.stDearrowFailed;
                delete img.dataset.stDearrowReveal;
            }
            restored++;
        }
        const revealed = doc.querySelectorAll('img[data-st-dearrow-reveal="1"]') || [];
        for (let i = 0; i < revealed.length; i++) {
            if (revealed[i]?.dataset) delete revealed[i].dataset.stDearrowReveal;
        }
        return restored;
    };

    const scan = () => {
        if (destroyed || !activeEnabled || !doc?.querySelectorAll) return;
        const imgs = doc.querySelectorAll(DEARROW_THUMB_IMG_SELECTOR) || [];
        const vh = typeof win?.innerHeight === 'number' && win.innerHeight > 0 ? win.innerHeight : 0;
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            if (!img) continue;
            if (img.closest?.('[hidden], ytd-browse[hidden], ytd-search[hidden], ytd-watch-flexy[hidden]')) continue;
            let highPriority = true;
            if (vh > 0 && typeof img.getBoundingClientRect === 'function') {
                const rect = img.getBoundingClientRect();
                if (rect.width === 0 && rect.height === 0) continue;
                if (rect.bottom < -600 || rect.top > vh + 1200) continue;
                highPriority = rect.bottom >= 0 && rect.top <= vh;
            }
            const vid = extractVideoIdFromThumbnail(img);
            if (!vid) continue;
            const prevVid = img.dataset?.stDearrowVid || '';
            if (prevVid && prevVid !== vid && img.dataset) {
                const oldHost = resolveOverlayHost(img);
                const oldOverlay = oldHost?.querySelector?.('.supratube-dearrow-overlay') || img.parentElement?.querySelector?.('.supratube-dearrow-overlay');
                if (oldOverlay) {
                    try { oldOverlay.remove?.(); } catch {}
                }
                delete img.dataset.stDearrowApplied;
                delete img.dataset.stDearrowMode;
                delete img.dataset.stDearrowPeeking;
                delete img.dataset.stDearrowUrl;
                delete img.dataset.stDearrowFailed;
                delete img.dataset.stDearrowOrigSrc;
                delete img.dataset.stDearrowReveal;
                img.dataset.stDearrowVid = vid;
                const curSrc = String(img.getAttribute?.('src') || img.src || '');
                if (curSrc && !curSrc.includes('dearrow-thumb.ajay.app')) {
                    img.dataset.stDearrowOrigSrc = curSrc;
                }
            }
            const cached = getCacheEntry(vid);
            if (cached) {
                applyToImg(img, vid, cached);
                continue;
            }
            enqueueVideo(vid, highPriority);
        }
        pump();
    };

    return {
        tick({ enabled = false, shiftPeek = true, simpleFallback = true } = {}) {
            if (destroyed) return false;
            const nextOn = Boolean(enabled);
            shiftPeekEnabled = Boolean(shiftPeek);
            simpleFallbackEnabled = Boolean(simpleFallback);
            if (!nextOn) {
                activeEnabled = false;
                setPeekMode(false);
                syncDearrowShieldState(doc, false);
                stopObserver();
                clearQueues();
                clearRescanTimer();
                restoreAll();
                return false;
            }
            injectDearrowStyles(doc);
            syncDearrowShieldState(doc, true);
            bindListeners();
            startObserver();
            activeEnabled = true;
            if (!shiftPeekEnabled && peeking) {
                setPeekMode(false);
            }
            if (!simpleFallbackEnabled) {
                removeSimpleOverlays();
            }
            scan();
            return true;
        },
        isPeeking: () => peeking,
        restoreAll,
        destroy() {
            destroyed = true;
            activeEnabled = false;
            setPeekMode(false);
            syncDearrowShieldState(doc, false);
            stopObserver();
            unbindListeners();
            clearQueues();
            pending.clear();
            clearRescanTimer();
            restoreAll();
        }
    };
}

// --- quality.js ---
const FALLBACK_ORDER = ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];

function parseQualityHeight(label) {
    const m = String(label || '').match(/(\d{3,4})\s*p/i);
    if (m) return parseInt(m[1], 10);
    const digits = String(label || '').replace(/^\D+/, '').slice(0, 4);
    const n = parseInt(digits, 10);
    return isFinite(n) ? n : 0;
}

function scoreFormatCandidate(item) {
    if (!item || item.isPlayable === false) return -1;
    const height = parseQualityHeight(item.qualityLabel) || (item.quality === 'hd1080' ? 1080 : 0);
    if (height > 1080) return -1;
    const label = String(item.qualityLabel || '').toLowerCase();
    const is1080 = height === 1080 || item.quality === 'hd1080';
    const is60 = /60|50/.test(label);
    const isPremium = Boolean(item.paygatedQualityDetails) || label.includes('premium');
    let score = height * 100;
    if (is1080) score += 100000;
    if (isPremium) score += 1000;
    if (is60) score += 200;
    return score;
}

function selectBest1080pFormat(qualityData) {
    if (!Array.isArray(qualityData) || !qualityData.length) return null;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < qualityData.length; i++) {
        const candidate = qualityData[i];
        const score = scoreFormatCandidate(candidate);
        if (score > bestScore) {
            bestScore = score;
            best = candidate;
        }
    }
    return best;
}

function selectFallbackQualityLevel(levels) {
    if (!Array.isArray(levels) || !levels.length) return null;
    for (let i = 0; i < FALLBACK_ORDER.length; i++) {
        if (levels.includes(FALLBACK_ORDER[i])) return FALLBACK_ORDER[i];
    }
    const valid = levels.find(l => l && l !== 'auto');
    return valid || null;
}

function apply1080pQuality(player, state, enabled = true, { isShorts = false } = {}) {
    if (!enabled || !player || state?.manualOverride) return false;
    try {
        if (isShorts) {
            const video = player.querySelector?.('video') || null;
            if (video && (Number(video.readyState) || 0) < 3 && (Number(video.currentTime) || 0) < 0.05) {
                return false;
            }
        }
        const curQ = isShorts && typeof player.getPlaybackQuality === 'function'
            ? String(player.getPlaybackQuality() || '')
            : '';

        if (typeof player.getAvailableQualityData === 'function') {
            const data = player.getAvailableQualityData();
            const best = selectBest1080pFormat(data);
            if (best) {
                const key = `${best.quality}:${best.formatId || ''}`;
                if (state.lastFormatId === key) return false;
                if (isShorts && curQ && curQ === best.quality) {
                    state.lastFormatId = key;
                    return false;
                }
                if (best.formatId && typeof player.setPlaybackQualityRange === 'function') {
                    player.setPlaybackQualityRange(best.quality, best.quality, best.formatId);
                } else if (typeof player.setPlaybackQualityRange === 'function') {
                    player.setPlaybackQualityRange(best.quality, best.quality);
                }
                if (typeof player.setPlaybackQuality === 'function') {
                    player.setPlaybackQuality(best.quality);
                }
                state.lastFormatId = key;
                return true;
            }
        }

        if (typeof player.getAvailableQualityLevels === 'function') {
            const level = selectFallbackQualityLevel(player.getAvailableQualityLevels());
            if (!level || state.lastFormatId === level) return false;
            if (isShorts && curQ && curQ === level) {
                state.lastFormatId = level;
                return false;
            }
            if (typeof player.setPlaybackQualityRange === 'function') {
                player.setPlaybackQualityRange(level, level);
            }
            if (typeof player.setPlaybackQuality === 'function') {
                player.setPlaybackQuality(level);
            }
            state.lastFormatId = level;
            return true;
        }
    } catch {}
    return false;
}

// --- geo-lang.js ---
const GEO_PROVIDERS = [
    { name: 'ipapi', url: 'https://ipapi.co/json/' },
    { name: 'freeipapi', url: 'https://freeipapi.com/api/json' },
    { name: 'ipwho', url: 'https://ipwho.is/' },
    { name: 'countryis', url: 'https://api.country.is/' }
];

function countryToLang(cc) {
    const code = String(cc || '').trim().toUpperCase();
    return COUNTRY_TO_LANG[code] || '';
}

function serializeGeoCookie(record) {
    return JSON.stringify({
        lang: normalizeBaseLang(record?.lang || ''),
        cc: String(record?.cc || '').toUpperCase(),
        ip: String(record?.ip || ''),
        ts: Number(record?.ts) || Date.now()
    });
}

function parseGeoCookie(cookieStr) {
    const raw = readCookie(cookieStr, GEO_COOKIE_NAME);
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || !parsed.lang) return null;
        return {
            lang: normalizeBaseLang(parsed.lang),
            cc: String(parsed.cc || '').toUpperCase(),
            ip: String(parsed.ip || ''),
            ts: Number(parsed.ts) || 0
        };
    } catch {
        return null;
    }
}

function extractLangFromGeoPayload(providerName, data) {
    if (!data || typeof data !== 'object') return null;
    if (providerName === 'ipwho' && data.success === false) return null;

    const cc = String(data.country_code || data.countryCode || data.country || '').trim().toUpperCase();
    const ip = String(data.ip || data.ipAddress || '').trim();
    let lang = '';

    if (typeof data.languages === 'string' && data.languages.trim()) {
        lang = normalizeBaseLang(data.languages.split(',')[0]);
    } else if (Array.isArray(data.languages) && data.languages.length) {
        lang = normalizeBaseLang(data.languages[0]);
    }
    if (!lang && cc) {
        lang = countryToLang(cc);
    }
    if (!lang) return null;
    return { lang, cc, ip };
}

let _inflightGeo = null;

async function resolveUserNativeLang(deps = {}) {
    const cookieStr = deps.cookieStr !== undefined
        ? deps.cookieStr
        : (typeof document !== 'undefined' ? document.cookie : '');
    const requestFn = deps.requestFn || (u => gmRequest(u, { anonymous: true, timeout: 6000 }));
    const setCookieFn = deps.setCookieFn || (line => {
        if (typeof document !== 'undefined') document.cookie = line;
    });
    const navigatorLang = deps.navigatorLang !== undefined
        ? deps.navigatorLang
        : (typeof navigator !== 'undefined' ? navigator.language : 'es');

    const cached = parseGeoCookie(cookieStr);
    const now = Date.now();
    if (cached?.lang) {
        if (now - cached.ts > CFG.geoRefreshMs && !_inflightGeo && deps.allowBackgroundRefresh !== false) {
            _inflightGeo = resolveFromProviders(requestFn, setCookieFn, navigatorLang).finally(() => {
                _inflightGeo = null;
            });
        }
        return cached.lang;
    }

    if (_inflightGeo && !deps.requestFn) {
        return _inflightGeo;
    }

    const work = resolveFromProviders(requestFn, setCookieFn, navigatorLang);
    if (!deps.requestFn) {
        _inflightGeo = work.finally(() => { _inflightGeo = null; });
    }
    return work;
}

async function resolveFromProviders(requestFn, setCookieFn, navigatorLang) {
    for (let i = 0; i < GEO_PROVIDERS.length; i++) {
        const provider = GEO_PROVIDERS[i];
        try {
            const res = await requestFn(provider.url);
            if (res.status !== 200 || !res.text) continue;
            const parsed = JSON.parse(res.text);
            const info = extractLangFromGeoPayload(provider.name, parsed);
            if (info?.lang) {
                const payload = serializeGeoCookie({ ...info, ts: Date.now() });
                setCookieFn(buildCookieString(GEO_COOKIE_NAME, payload, CFG.geoCookieMaxAgeSec, '.youtube.com'));
                return info.lang;
            }
        } catch {}
    }

    const fallbackLang = normalizeBaseLang(navigatorLang) || 'es';
    const payload = serializeGeoCookie({ lang: fallbackLang, cc: '', ip: '', ts: Date.now() });
    setCookieFn(buildCookieString(GEO_COOKIE_NAME, payload, CFG.geoCookieMaxAgeSec, '.youtube.com'));
    return fallbackLang;
}

// --- subtitles.js ---
function readTrackText(field) {
    if (!field) return '';
    if (typeof field === 'string') return field;
    if (field.simpleText) return field.simpleText;
    if (Array.isArray(field.runs)) return field.runs.map(r => r.text || '').join('');
    return '';
}

const TRACK_NAME_LANG_PATTERNS = Object.freeze([
    [/^(?:espa[ñn]ol|spanish)(?:\s*\(|\s|$)/i, 'es'],
    [/^(?:ingl[eé]s|english)(?:\s*\(|\s|$)/i, 'en'],
    [/^(?:ruso|russian|русский)(?:\s*\(|\s|$)/i, 'ru'],
    [/^(?:chino|chinese|中文|简体中文|繁體中文)(?:\s*\(|\s|$)/i, 'zh'],
    [/^(?:japon[eé]s|japanese|日本語)(?:\s*\(|\s|$)/i, 'ja'],
    [/^(?:portugu[eê]s|portuguese)(?:\s*\(|\s|$)/i, 'pt'],
    [/^(?:franc[eé]s|french)(?:\s*\(|\s|$)/i, 'fr'],
    [/^(?:alem[aá]n|german)(?:\s*\(|\s|$)/i, 'de'],
    [/^(?:italiano|italian)(?:\s*\(|\s|$)/i, 'it'],
    [/^(?:coreano|korean)(?:\s*\(|\s|$)/i, 'ko']
]);

function detectLangFromTrackDisplayName(name) {
    const raw = String(name || '').trim();
    if (!raw) return '';
    for (let i = 0; i < TRACK_NAME_LANG_PATTERNS.length; i++) {
        if (TRACK_NAME_LANG_PATTERNS[i][0].test(raw)) {
            return TRACK_NAME_LANG_PATTERNS[i][1];
        }
    }
    return '';
}

function getTrackLanguageInfoSafe(track) {
    if (!track || typeof track !== 'object') return null;
    if (typeof track.getLanguageInfo === 'function') {
        try {
            return track.getLanguageInfo() || null;
        } catch {
            return track.Vb || null;
        }
    }
    return track.Vb || null;
}

function readTrackNameString(track, langInfo) {
    return (
        (typeof langInfo?.getName === 'function' ? langInfo.getName() : '') ||
        langInfo?.name ||
        (typeof track.getName === 'function' ? track.getName() : '') ||
        readTrackText(track.name || track.displayName)
    );
}

function isDefaultAudioTrack(track) {
    if (!track || typeof track !== 'object') return false;
    if (track.isDefault === true) return true;
    if (typeof track.getIsDefault === 'function' && track.getIsDefault() === true) return true;
    const langInfo = getTrackLanguageInfoSafe(track);
    if (langInfo?.isDefault === true) return true;
    if (typeof langInfo?.getIsDefault === 'function' && langInfo.getIsDefault() === true) return true;
    return track.Vb?.isDefault === true;
}

function extractSingleAudioTrackLang(track) {
    if (!track) return '';
    const langInfo = getTrackLanguageInfoSafe(track);
    const langInfoId = (typeof langInfo?.getId === 'function' ? langInfo.getId() : '') || langInfo?.id || '';
    const vbId = (typeof track.Vb?.getId === 'function' ? track.Vb.getId() : '') || track.Vb?.id || '';
    const directId = (typeof track.getId === 'function' ? track.getId() : '') || track.id || track.audioTrackId || '';
    const directCode = normalizeBaseLang(track.languageCode);
    return (
        extractLangFromAudioTrackId(langInfoId) ||
        extractLangFromAudioTrackId(vbId) ||
        extractLangFromAudioTrackId(directId) ||
        (!isUndeterminedLang(directCode) ? directCode : '') ||
        extractLangFromAudioTrackId(track.captions?.id) ||
        detectLangFromTrackDisplayName(readTrackNameString(track, langInfo))
    );
}

function isAutoDubbedTrack(track) {
    if (!track) return false;
    if (track.isAutoDubbed === true) return true;
    if (typeof track.isAutoDubbed === 'function' && track.isAutoDubbed() === true) return true;
    if (typeof track.getIsAutoDubbed === 'function' && track.getIsAutoDubbed() === true) return true;
    const langInfo = getTrackLanguageInfoSafe(track);
    if (langInfo?.isAutoDubbed === true) return true;
    if (typeof langInfo?.getIsAutoDubbed === 'function' && langInfo.getIsAutoDubbed() === true) return true;
    return isDubbedAutoAudioTrackId(track.id || track.audioTrackId);
}

function detectVideoAudioLang({ activeAudioTrack, availableAudioTracks, adaptiveFormats, captionTracks, playerResponse }) {
    // Active audio track represents what the viewer actually hears (including AI auto-dubbed tracks like Español US).
    const activeLang = extractSingleAudioTrackLang(activeAudioTrack);
    if (activeLang) {
        return activeLang;
    }

    if (Array.isArray(availableAudioTracks)) {
        const defaultTrack = availableAudioTracks.find(t => isDefaultAudioTrack(t) && extractSingleAudioTrackLang(t));
        if (defaultTrack) return extractSingleAudioTrackLang(defaultTrack);

        const originalTrack = availableAudioTracks.find(t => !isAutoDubbedTrack(t) && extractSingleAudioTrackLang(t));
        if (originalTrack) return extractSingleAudioTrackLang(originalTrack);

        const anyTrack = availableAudioTracks.find(t => extractSingleAudioTrackLang(t));
        if (anyTrack) return extractSingleAudioTrackLang(anyTrack);
    }

    if (Array.isArray(adaptiveFormats)) {
        const defFmt = adaptiveFormats.find(
            f => f?.audioTrack?.audioIsDefault && extractLangFromAudioTrackId(f?.audioTrack?.id)
        );
        const defLang = extractLangFromAudioTrackId(defFmt?.audioTrack?.id);
        if (defLang) return defLang;

        const origFmt = adaptiveFormats.find(
            f => f?.audioTrack?.id && !isDubbedAutoAudioTrackId(f.audioTrack.id) && extractLangFromAudioTrackId(f.audioTrack.id)
        );
        const origLang = extractLangFromAudioTrackId(origFmt?.audioTrack?.id);
        if (origLang) return origLang;
    }

    if (Array.isArray(captionTracks)) {
        const asrTrack = captionTracks.find(
            t => t && (t.kind === 'asr' || String(t.vssId || t.vss_id || '').startsWith('a.')) && !isUndeterminedLang(t.languageCode)
        );
        if (asrTrack?.languageCode) {
            return normalizeBaseLang(asrTrack.languageCode);
        }
    }

    const microLang =
        playerResponse?.videoDetails?.defaultAudioLanguage ||
        playerResponse?.microformat?.playerMicroformatRenderer?.defaultAudioLanguage;
    if (microLang && !isUndeterminedLang(microLang)) return normalizeBaseLang(microLang);

    if (Array.isArray(captionTracks) && captionTracks.length === 1 && !isUndeterminedLang(captionTracks[0]?.languageCode)) {
        return normalizeBaseLang(captionTracks[0].languageCode);
    }

    return activeLang || '';
}

/** Find the best audio track matching userLang among multi-audio YouTube tracks, preferring non-auto-dubbed native dubs. */
function findBestUserAudioTrack(availableAudioTracks, userLang) {
    const base = normalizeBaseLang(userLang);
    if (!base || !Array.isArray(availableAudioTracks) || availableAudioTracks.length < 2) return null;
    const matches = availableAudioTracks.filter(t => t && extractSingleAudioTrackLang(t) === base);
    if (!matches.length) return null;
    const scored = matches.map(t => {
        let score = 0;
        if (!isAutoDubbedTrack(t)) score += 50;
        if (isDefaultAudioTrack(t)) score += 5;
        return { track: t, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].track;
}

/** Mark that the user manually chose an audio track on videoId so SupraTube will not override it. */
function markManualAudioTrackSelection(win = typeof window !== 'undefined' ? window : null, videoId = '') {
    const vid = String(videoId || getVideoId(win?.location?.href || '') || '').trim();
    if (!vid) return;
    const ctrl = getFallbackCtrl(win);
    ctrl.manualAudioByVid.add(vid);
    try { getStorageSafe()?.setItem?.(`supratube_manual_audio_${vid}`, '1'); } catch {}
}

/**
 * Automatically switch a multi-audio video to userLang (e.g. 'es' on MrBeast) unless the user manually chose another track.
 * If an auto-switched video is later changed away by the user, detects the drift and locks in manual override.
 */
function applyPreferredAudioTrack(player, { userLang = 'es', videoId = '', manualOverride = false, win = typeof window !== 'undefined' ? window : null } = {}) {
    const ctrl = getFallbackCtrl(win);
    const baseUser = normalizeBaseLang(userLang);
    const activeLang = extractSingleAudioTrackLang(player?.getAudioTrack?.());
    if (!player || !baseUser || manualOverride) {
        return { switched: false, activeLang };
    }
    if (videoId) {
        let storedManual = false;
        try { storedManual = getStorageSafe()?.getItem?.(`supratube_manual_audio_${videoId}`) === '1'; } catch {}
        if (storedManual) ctrl.manualAudioByVid.add(videoId);
        if (ctrl.manualAudioByVid.has(videoId)) {
            return { switched: false, activeLang };
        }
        if (ctrl.autoAudioConfirmedByVid.has(videoId) && activeLang && activeLang !== baseUser) {
            markManualAudioTrackSelection(win, videoId);
            return { switched: false, activeLang, manualDetected: true };
        }
    }

    if (activeLang === baseUser) {
        if (videoId) {
            ctrl.autoAudioAppliedByVid.set(videoId, baseUser);
            ctrl.autoAudioConfirmedByVid.add(videoId);
        }
        return { switched: false, activeLang: baseUser };
    }

    const attempts = videoId ? (ctrl.autoAudioAttemptsByVid.get(videoId) || 0) : 0;
    if (videoId && attempts >= 2) {
        return { switched: false, activeLang };
    }

    const available = player.getAvailableAudioTracks?.();
    const bestTrack = findBestUserAudioTrack(available, baseUser);
    if (bestTrack && typeof player.setAudioTrack === 'function') {
        if (videoId) ctrl.autoAudioAttemptsByVid.set(videoId, attempts + 1);
        try {
            player.setAudioTrack(bestTrack);
            if (videoId) ctrl.autoAudioAppliedByVid.set(videoId, baseUser);
            const postLang = extractSingleAudioTrackLang(player.getAudioTrack?.()) || baseUser;
            if (videoId && postLang === baseUser) ctrl.autoAudioConfirmedByVid.add(videoId);
            return { switched: true, activeLang: baseUser, track: bestTrack };
        } catch {}
    }
    return { switched: false, activeLang };
}

function findBestNativeCaptionTrack(tracks, userLang) {
    const base = normalizeBaseLang(userLang);
    if (!base || !Array.isArray(tracks) || !tracks.length) return null;
    const matching = tracks.filter(t => t && normalizeBaseLang(t.languageCode) === base);
    if (!matching.length) return null;

    const scored = matching.map(t => {
        const isAsr = t.kind === 'asr' || String(t.vssId || t.vss_id || '').startsWith('a.');
        const code = String(t.languageCode || '').toLowerCase();
        let score = isAsr ? 10 : 50;
        if (code === base) score += 15;
        if (code === `${base}-419` || code === `${base}-mx` || code === `${base}-es`) score += 10;
        return { track: t, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].track;
}

function findTranslationSourceTrack(tracks) {
    if (!Array.isArray(tracks) || !tracks.length) return null;
    const translatable = tracks.filter(t => t && t.isTranslatable !== false && t.is_translateable !== false);
    const pool = translatable.length ? translatable : tracks.filter(Boolean);
    if (!pool.length) return null;

    const manualEn = pool.find(t => normalizeBaseLang(t.languageCode) === 'en' && t.kind !== 'asr');
    if (manualEn) return manualEn;
    const asrEn = pool.find(t => normalizeBaseLang(t.languageCode) === 'en');
    if (asrEn) return asrEn;
    const anyAsr = pool.find(t => t.kind === 'asr' || String(t.vssId || t.vss_id || '').startsWith('a.'));
    return anyAsr || pool[0];
}

function findTranslationTarget(translationLanguages, userLang) {
    const base = normalizeBaseLang(userLang);
    if (!base || !Array.isArray(translationLanguages)) return null;
    const exact = translationLanguages.find(l => normalizeBaseLang(l.languageCode) === base);
    if (!exact) return null;
    return {
        languageCode: exact.languageCode,
        languageName: readTrackText(exact.languageName) || exact.languageCode
    };
}

/** Match a track entry from player.getOption('captions', 'tracklist') to preserve full YouTube metadata. */
function findMatchingTracklistItem(tracklist, targetTrack) {
    if (!Array.isArray(tracklist) || !targetTrack) return null;
    const wantVss = targetTrack.vss_id || targetTrack.vssId || '';
    const wantBase = normalizeBaseLang(targetTrack.languageCode);
    const wantKind = targetTrack.kind || '';
    return (
        tracklist.find(t => wantVss && (t.vss_id || t.vssId) === wantVss) ||
        tracklist.find(t => normalizeBaseLang(t.languageCode) === wantBase && (t.kind || '') === wantKind) ||
        tracklist.find(t => normalizeBaseLang(t.languageCode) === wantBase) ||
        null
    );
}

/** Build the track object passed to player.setOption('captions', 'track', ...), keeping native fields. */
function buildPlayerTrackArg(track, translationTarget = null, nativeTrack = null) {
    const base = (nativeTrack && typeof nativeTrack === 'object') ? { ...nativeTrack } : {};
    const obj = {
        ...base,
        languageCode: track.languageCode || base.languageCode,
        languageName: readTrackText(track.name || track.languageName || base.languageName) || track.languageCode,
        kind: track.kind ?? base.kind ?? '',
        displayName: readTrackText(track.displayName || track.name || base.displayName) || track.languageCode,
        is_translateable: base.is_translateable ?? track.is_translateable ?? track.isTranslatable ?? true,
        vss_id: base.vss_id || track.vss_id || track.vssId || ''
    };
    if (translationTarget) {
        obj.translationLanguage = {
            languageCode: translationTarget.languageCode,
            languageName: translationTarget.languageName
        };
    } else {
        delete obj.translationLanguage;
    }
    return obj;
}

function chooseSubtitleAction({
    videoLang,
    userLang,
    captionTracks,
    translationLanguages,
    captionsCurrentlyOn,
    autoActivatedByScript
}) {
    const baseVideo = normalizeBaseLang(videoLang);
    const baseUser = normalizeBaseLang(userLang);
    if (!baseUser) return { action: 'noop' };

    if (baseVideo && baseVideo === baseUser) {
        if (autoActivatedByScript && captionsCurrentlyOn) {
            return { action: 'disable' };
        }
        return { action: 'noop' };
    }

    if (!baseVideo && !Array.isArray(captionTracks)) {
        return { action: 'noop' };
    }

    const nativeTrack = findBestNativeCaptionTrack(captionTracks, baseUser);
    if (nativeTrack) {
        return { action: 'select_native', track: nativeTrack };
    }

    const sourceTrack = findTranslationSourceTrack(captionTracks);
    const translationTarget = findTranslationTarget(translationLanguages, baseUser);
    if (sourceTrack && translationTarget) {
        return { action: 'translate', sourceTrack, translationTarget };
    }

    return { action: 'noop' };
}

function getStorageSafe(explicitStorage) {
    if (explicitStorage) return explicitStorage;
    try {
        return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
        return null;
    }
}

function isMatchingActiveTrack(activeTrack, decision) {
    if (!activeTrack?.languageCode) return false;
    if (decision.action === 'select_native') {
        return (
            normalizeBaseLang(activeTrack.languageCode) === normalizeBaseLang(decision.track.languageCode) &&
            !activeTrack.translationLanguage?.languageCode
        );
    }
    if (decision.action === 'translate') {
        return (
            normalizeBaseLang(activeTrack.languageCode) === normalizeBaseLang(decision.sourceTrack.languageCode) &&
            normalizeBaseLang(activeTrack.translationLanguage?.languageCode) === normalizeBaseLang(decision.translationTarget.languageCode)
        );
    }
    return false;
}

const TIMEDTEXT_URL_RE = /\/api\/timedtext\b/;
const FALLBACK_BOX_ID = 'supratube-fallback-captions';
const MODULE_FALLBACK_HOLDER = {};
const MODULE_TT_HOLDER = {};

/** Encode byte array to standard base64 across browser and Node runtimes. */
function encodeBase64Bytes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const chunk = 0x8000;
    let bin = '';
    for (let i = 0; i < u8.length; i += chunk) {
        bin += String.fromCharCode(...u8.subarray(i, i + chunk));
    }
    if (typeof btoa === 'function') return btoa(bin);
    return Buffer.from(u8).toString('base64');
}

/** Decode base64 string into Uint8Array across browser and Node runtimes. */
function decodeBase64ToBytes(b64) {
    const clean = String(b64 || '').trim();
    if (!clean) return new Uint8Array(0);
    if (typeof atob === 'function') {
        const bin = atob(clean);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
    }
    return new Uint8Array(Buffer.from(clean, 'base64'));
}

/** Return or initialize per-window timedtext capture and block state. */
function getTtState(win) {
    const host = win || MODULE_TT_HOLDER;
    if (!host.__supratubeTtState) {
        host.__supratubeTtState = {
            originCuesByVid: new Map(),
            healthyLangByVid: new Map(),
            failedByVid: new Map(),
            directBlockedByVid: new Set(),
            rawUrlsByVid: new Map(),
            onFailureCallbacks: new Map()
        };
    }
    return host.__supratubeTtState;
}

function getFallbackCtrl(win) {
    const host = win || MODULE_FALLBACK_HOLDER;
    if (!host.__supratubeFallbackCtrl) {
        host.__supratubeFallbackCtrl = {
            activeVid: null,
            activePlayer: null,
            inflightVid: null,
            forceOverlay: false,
            whisperVid: null,
            whisperManualForce: false,
            manualForcePendingVid: null,
            manualOverlayActive: false,
            hasReceivedWhisperCaption: false,
            lastWhisperPct: 0,
            lastIaDomClickTs: 0,
            showWhisperLine: null,
            stopWhisper: null,
            stopInPageStt: null,
            stopPretranscribe: null,
            tickFallbackLoop: null,
            ccUi: null,
            sameLangVideos: new Set(),
            manualAudioByVid: new Set(),
            autoAudioAppliedByVid: new Map(),
            autoAudioConfirmedByVid: new Set(),
            autoAudioAttemptsByVid: new Map(),
            stopLoop: null,
            watchdogTimer: null,
            bgPreVid: null,
            bgPreKey: null,
            stopBgPretranscribe: null,
            iaDownloadInFlightVid: null,
            cache: new Map(),
            aiSrtByVid: new Map(),
            directAudioCache: null,
            torrentManifestCache: new Map(),
            torrentManifestInflight: new Map()
        };
    }
    return host.__supratubeFallbackCtrl;
}

/** Return true while fallback or live Whisper captions are actively driving subtitles for videoId. */
function isFallbackCaptionsActive(win = typeof window !== 'undefined' ? window : null, videoId = '') {
    const ctrl = getFallbackCtrl(win);
    if (!videoId) return Boolean(ctrl.activeVid || ctrl.whisperVid);
    return ctrl.activeVid === videoId || ctrl.whisperVid === videoId;
}

/** Return true while manual AI captions (Whisper or manual overlay) are active for videoId. */
function isManualAiCaptionsActive(win = typeof window !== 'undefined' ? window : null, videoId = '') {
    const ctrl = getFallbackCtrl(win);
    if (!videoId) {
        return Boolean((ctrl.whisperVid && ctrl.whisperManualForce) || (ctrl.activeVid && ctrl.manualOverlayActive) || ctrl.manualForcePendingVid);
    }
    return Boolean(
        (ctrl.whisperVid === videoId && ctrl.whisperManualForce) ||
        (ctrl.activeVid === videoId && ctrl.manualOverlayActive) ||
        ctrl.manualForcePendingVid === videoId
    );
}

function setBoundedCache(map, key, value, limit = 20) {
    if (map.has(key)) map.delete(key);
    while (map.size >= limit) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
    map.set(key, value);
}

/** Decode numeric and standard HTML entities across one or more escape passes. */
function decodeHtmlEntities(str, passes = 1) {
    let out = String(str ?? '');
    const limit = Math.max(1, Number(passes) || 1);
    for (let pass = 0; pass < limit; pass++) {
        if (!out.includes('&')) break;
        out = out.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi, (m, dec, hex, named) => {
            if (dec !== undefined) {
                const code = parseInt(dec, 10);
                return Number.isFinite(code) ? String.fromCodePoint(code) : m;
            }
            if (hex !== undefined) {
                const code = parseInt(hex, 16);
                return Number.isFinite(code) ? String.fromCodePoint(code) : m;
            }
            return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[named.toLowerCase()] || m;
        });
    }
    return out;
}

/** Parse YouTube json3 timedtext payload into sorted second-based cue objects, preserving word offsets when present. */
function parseJson3Cues(dataOrText) {
    let data = dataOrText;
    if (typeof dataOrText === 'string') {
        const trimmed = dataOrText.trim();
        if (!trimmed || trimmed[0] !== '{') return [];
        try {
            data = JSON.parse(trimmed);
        } catch {
            return [];
        }
    }
    if (!data || !Array.isArray(data.events)) return [];
    const out = [];
    for (let i = 0; i < data.events.length; i++) {
        const ev = data.events[i];
        if (!Array.isArray(ev?.segs) || !ev.segs.length) continue;
        const text = ev.segs.map(s => s?.utf8 || '').join('').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const tStartMs = Number(ev.tStartMs) || 0;
        const start = tStartMs / 1000;
        const dur = (Number(ev.dDurationMs) || 0) / 1000;
        const end = dur > 0 ? start + dur : start + 4;
        const prev = out.length ? out[out.length - 1] : null;
        if (prev && Math.abs(prev.start - start) < 0.05 && prev.text === text) {
            continue;
        }
        if (prev && start > prev.start + 0.04 && prev.end > start) {
            prev.end = start;
        }

        const hasOffsets = ev.segs.some(s => (Number(s?.tOffsetMs) || 0) > 0);
        let words = null;
        if (hasOffsets) {
            words = [];
            for (let k = 0; k < ev.segs.length; k++) {
                const seg = ev.segs[k];
                const segToks = String(seg?.utf8 || '').replace(/\u200b/g, '').trim().split(/\s+/).filter(Boolean);
                if (!segToks.length) continue;
                const baseSec = (tStartMs + (Number(seg?.tOffsetMs) || 0)) / 1000;
                for (let wIdx = 0; wIdx < segToks.length; wIdx++) {
                    const wStart = +Math.max(start, baseSec + wIdx * 0.14).toFixed(3);
                    if (words.length) {
                        const prevW = words[words.length - 1];
                        if (wStart > prevW.s) prevW.e = +Math.max(prevW.s + 0.04, wStart).toFixed(3);
                    }
                    words.push({ w: segToks[wIdx], s: wStart, e: +(wStart + 0.25).toFixed(3) });
                }
            }
            if (words.length) {
                const lastW = words[words.length - 1];
                lastW.e = +Math.max(lastW.s + 0.04, end).toFixed(3);
            } else {
                words = null;
            }
        }
        out.push({ start, end, text, ...(words ? { words } : {}) });
    }
    return out;
}

function parseVttClockSeconds(rawClock) {
    const clean = String(rawClock || '').trim().replace(',', '.');
    const parts = clean.split(':').map(Number);
    if (!parts.length || parts.some(n => !Number.isFinite(n))) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0];
}

function parseVttCues(rawVtt) {
    const raw = String(rawVtt || '').replace(/\r\n?/g, '\n');
    const parsedCues = [];
    for (const block of raw.split(/\n\n+/)) {
        const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
        if (!lines.length) continue;
        if (/^(?:WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
        const timeIdx = lines.findIndex(l => l.includes('-->'));
        if (timeIdx < 0) continue;
        const arrowParts = lines[timeIdx].split('-->');
        if (arrowParts.length < 2) continue;
        const start = parseVttClockSeconds(arrowParts[0]);
        const end = parseVttClockSeconds(arrowParts[1].trim().split(/\s+/)[0]);
        const dur = Math.max(0, end - start);
        const textLines = lines
            .slice(timeIdx + 1)
            .map(l => decodeHtmlEntities(l.replace(/<[^>]*>/g, ''), 2).replace(/\s+/g, ' ').trim())
            .filter(Boolean);
        if (textLines.length) {
            parsedCues.push({ start, end: end > start ? end : start + dur, dur, textLines });
        }
    }
    if (!parsedCues.length) return [];

    // YouTube ASR WebVTT uses two-line rolling overlap and <=50ms transition flushes.
    const isRollingYt = /<c(?:\.[^>]+)?>|<\d{2}:\d{2}:\d{2}\.\d{3}>/.test(raw) ||
        /^Kind:\s*captions/im.test(raw) ||
        parsedCues.some(c => c.dur > 0 && c.dur <= 0.05);

    const out = [];
    if (!isRollingYt) {
        for (const c of parsedCues) {
            const text = c.textLines.join(' ').replace(/\s+/g, ' ').trim();
            if (!text) continue;
            const prev = out[out.length - 1];
            if (prev && prev.text === text && Math.abs(c.start - prev.start) < 0.2) continue;
            out.push({ start: c.start, end: c.dur > 0 ? c.start + c.dur : c.start + 4, text });
        }
        return out;
    }

    let prevLine = '';
    let prevEnd = 0;
    for (const c of parsedCues) {
        const isTinyFlush = c.dur <= 0.05;
        const picked = [];
        for (const line of c.textLines) {
            const isCarry = line === prevLine && (c.textLines.length > 1 || isTinyFlush || Math.abs(c.start - prevEnd) < 0.25);
            if (isCarry) continue;
            const lastOut = out[out.length - 1];
            if (lastOut && lastOut.text === line && Math.abs(c.start - lastOut.start) < 1.5) continue;
            if (isTinyFlush && lastOut && lastOut.text.endsWith(line)) continue;
            picked.push(line);
        }
        prevLine = c.textLines[c.textLines.length - 1] || prevLine;
        prevEnd = c.end;
        const text = picked.join(' ').replace(/\s+/g, ' ').trim();
        if (text) out.push({ start: c.start, end: c.dur > 0.05 ? c.start + c.dur : c.start + 2.5, text });
    }
    return out;
}

/** Parse json3, XML timedtext (<p>/<text>), or WebVTT payloads into cue objects. */
function parseTimedtextResponseText(bodyText) {
    const trimmed = String(bodyText || '').trim();
    if (!trimmed) return [];
    if (trimmed[0] === '{') return parseJson3Cues(trimmed);
    if (trimmed.includes('WEBVTT') || trimmed.includes('-->')) {
        const vttCues = parseVttCues(trimmed);
        if (vttCues.length) return vttCues;
    }
    if (trimmed[0] !== '<') return [];
    const cues = [];
    for (const m of trimmed.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
        const tAttr = /\bt="([\d.]+)"/.exec(m[1])?.[1];
        const dAttr = /\bd="([\d.]+)"/.exec(m[1])?.[1];
        const sAttr = /\bstart="([\d.]+)"/.exec(m[1])?.[1];
        const durAttr = /\bdur="([\d.]+)"/.exec(m[1])?.[1];
        const t = tAttr !== undefined ? Number(tAttr) / 1000 : Number(sAttr || 0);
        const d = dAttr !== undefined ? Number(dAttr) / 1000 : Number(durAttr || 0);
        const txt = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ''), 2).replace(/\s+/g, ' ').trim();
        if (txt) cues.push({ start: t, end: d > 0 ? t + d : t + 4, text: txt });
    }
    if (!cues.length) {
        for (const m of trimmed.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
            const t = Number(/\bstart="([\d.]+)"/.exec(m[1])?.[1] || 0);
            const d = Number(/\bdur="([\d.]+)"/.exec(m[1])?.[1] || 0);
            const txt = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ''), 2).replace(/\s+/g, ' ').trim();
            if (txt) cues.push({ start: t, end: d > 0 ? t + d : t + 4, text: txt });
        }
    }
    return cues;
}

function recordTimedtextOutcome(win, rawUrl, status, bodyText) {
    let parsedUrl;
    try {
        parsedUrl = new URL(String(rawUrl), win?.location?.origin || 'https://www.youtube.com');
    } catch {
        return;
    }
    const vid = parsedUrl.searchParams.get('v');
    if (!vid) return;

    const lang = normalizeBaseLang(parsedUrl.searchParams.get('lang'));
    const tlang = normalizeBaseLang(parsedUrl.searchParams.get('tlang'));
    const st = getTtState(win);

    const cleanUrl = new URL(parsedUrl.toString());
    cleanUrl.searchParams.delete('tlang');
    cleanUrl.searchParams.set('fmt', 'json3');
    if (tlang || parsedUrl.searchParams.has('pot')) {
        st.rawUrlsByVid.set(vid, cleanUrl.toString());
    }

    const cues = (status >= 200 && status < 300) ? parseTimedtextResponseText(bodyText) : [];
    if (status >= 400 || cues.length === 0) {
        if (!tlang && (status >= 400 || !parsedUrl.searchParams.has('pot'))) {
            st.directBlockedByVid.add(vid);
        }
        st.failedByVid.set(vid, { status, hasTlang: Boolean(tlang), lang, ts: Date.now() });
        const cb = st.onFailureCallbacks.get(vid);
        if (typeof cb === 'function') {
            st.onFailureCallbacks.delete(vid);
            try { cb(vid); } catch {}
        }
        return;
    }

    if (!tlang) {
        st.originCuesByVid.set(vid, { lang, cues, ts: Date.now() });
    }
    st.healthyLangByVid.set(vid, tlang || lang);
}

/**
 * Intercept YouTube /api/timedtext fetch & XHR responses to detect HTTP 429 or empty bodies
 * immediately and preserve origin-language cues when only &tlang= fails.
 */
function installTimedtextMonitor(win = typeof window !== 'undefined' ? window : null) {
    if (!win || win.__supratubeTtMonitor) return;
    win.__supratubeTtMonitor = true;

    if (typeof win.fetch === 'function') {
        const origFetch = win.fetch;
        win.fetch = function (input, init) {
            let url = '';
            try { url = typeof input === 'string' ? input : (input?.url || ''); } catch {}
            const p = origFetch.apply(this == null ? win : this, arguments);
            if (!TIMEDTEXT_URL_RE.test(url)) return p;
            return p.then(resp => {
                try {
                    const reader = resp?.clone ? resp.clone() : resp;
                    if (reader && typeof reader.text === 'function') {
                        Promise.resolve(reader.text())
                            .then(txt => recordTimedtextOutcome(win, url, resp.status || 0, txt))
                            .catch(() => recordTimedtextOutcome(win, url, resp?.status || 0, ''));
                    } else {
                        recordTimedtextOutcome(win, url, resp?.status || 0, '');
                    }
                } catch {}
                return resp;
            }).catch(err => {
                recordTimedtextOutcome(win, url, 0, '');
                throw err;
            });
        };
    }

    try {
        const proto = win.XMLHttpRequest?.prototype;
        if (proto && !proto.__supratubeTtHooked) {
            proto.__supratubeTtHooked = true;
            const origOpen = proto.open;
            const origSend = proto.send;
            proto.open = function (method, url) {
                this.__supratubeTtUrl = String(url || '');
                return origOpen.apply(this, arguments);
            };
            proto.send = function () {
                const reqUrl = this.__supratubeTtUrl || '';
                if (TIMEDTEXT_URL_RE.test(reqUrl) && typeof this.addEventListener === 'function') {
                    this.addEventListener('loadend', () => {
                        try {
                            let body = '';
                            if (this.responseType === '' || this.responseType === 'text') {
                                body = this.responseText || '';
                            } else if (this.response && typeof this.response === 'object') {
                                body = JSON.stringify(this.response);
                            } else if (typeof this.response === 'string') {
                                body = this.response;
                            }
                            recordTimedtextOutcome(win, reqUrl, this.status || 0, body);
                        } catch {}
                    }, { once: true });
                }
                return origSend.apply(this, arguments);
            };
        }
    } catch {}
}

/** Build the deterministic base64 protobuf params for YouTube PAmodern_transcript_view get_panel calls. */
function buildTranscriptPanelParams(videoId) {
    const vid = String(videoId || '').trim();
    if (!vid) return '';
    const enc = typeof TextEncoder === 'function'
        ? new TextEncoder().encode(vid)
        : Array.from(unescape(encodeURIComponent(vid)), c => c.charCodeAt(0));
    const inner = [0x0a, enc.length, ...enc, 0x18, 0x01];
    const outer = [0xaa, 0x09, inner.length, ...inner];
    return encodeBase64Bytes(outer);
}

/** Parse a player timestamp string ("0:03", "12:34", "1:02:03") into seconds. */
function parseTimestampSeconds(ts) {
    const clean = String(ts || '').trim();
    if (!/^\d+(?::\d{1,2}){1,2}$/.test(clean)) return null;
    const parts = clean.split(':').map(Number);
    if (parts.some(n => !Number.isFinite(n))) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function findNestedStartSeconds(node) {
    if (!node || typeof node !== 'object') return null;
    if (typeof node.startTimeSeconds === 'number' && Number.isFinite(node.startTimeSeconds)) {
        return node.startTimeSeconds;
    }
    if (typeof node.startMs === 'string' || typeof node.startMs === 'number') {
        const ms = Number(node.startMs);
        if (Number.isFinite(ms)) return ms / 1000;
    }
    const vals = Array.isArray(node) ? node : Object.values(node);
    for (let i = 0; i < vals.length; i++) {
        if (vals[i] && typeof vals[i] === 'object') {
            const hit = findNestedStartSeconds(vals[i]);
            if (hit !== null) return hit;
        }
    }
    return null;
}

/** Extract timed subtitle segments from YouTube /youtubei/v1/get_panel (or legacy get_transcript) JSON. */
function parseTranscriptPanelResponse(data) {
    if (!data || typeof data !== 'object') return [];
    const raw = [];
    const walk = node => {
        if (!node || typeof node !== 'object') return;
        if (node.timelineItemViewModel) {
            const item = node.timelineItemViewModel;
            const nestedSegs = [];
            const collectSegs = n => {
                if (!n || typeof n !== 'object') return;
                if (n.transcriptSegmentViewModel) {
                    nestedSegs.push(n.transcriptSegmentViewModel);
                    return;
                }
                const ch = Array.isArray(n) ? n : Object.values(n);
                for (let i = 0; i < ch.length; i++) collectSegs(ch[i]);
            };
            collectSegs(item.contentItems || item);
            const text = nestedSegs.map(s => s?.simpleText || '').join(' ').replace(/\s+/g, ' ').trim();
            const tsSec = findNestedStartSeconds(item) ?? parseTimestampSeconds(nestedSegs[0]?.timestamp ?? item.timestamp);
            if (text && tsSec !== null) {
                raw.push({ start: tsSec, end: null, text });
            }
            return;
        }
        if (node.transcriptSegmentViewModel) {
            const vm = node.transcriptSegmentViewModel;
            const text = String(vm.simpleText || '').replace(/\s+/g, ' ').trim();
            const tsSec = parseTimestampSeconds(vm.timestamp);
            if (text && tsSec !== null) {
                raw.push({ start: tsSec, end: null, text });
            }
            return;
        }
        if (node.transcriptSegmentRenderer) {
            const sr = node.transcriptSegmentRenderer;
            const text = (sr.snippet?.runs || []).map(r => r?.text || '').join('').replace(/\s+/g, ' ').trim();
            const startMs = Number(sr.startMs);
            const endMs = Number(sr.endMs);
            if (text && Number.isFinite(startMs)) {
                raw.push({
                    start: startMs / 1000,
                    end: Number.isFinite(endMs) && endMs > startMs ? endMs / 1000 : null,
                    text
                });
            }
            return;
        }
        const children = Array.isArray(node) ? node : Object.values(node);
        for (let i = 0; i < children.length; i++) walk(children[i]);
    };
    walk(data);

    raw.sort((a, b) => a.start - b.start);
    const deduped = [];
    const seen = new Set();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        const key = `${item.start}|${item.text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push({ ...item });
    }
    for (let i = 0; i < deduped.length; i++) {
        const cur = deduped[i];
        if (!(cur.end > cur.start)) {
            const next = deduped[i + 1];
            cur.end = next && next.start > cur.start ? next.start : cur.start + 6;
        }
    }
    return deduped;
}

const ST_INSEPARABLE_PAIR_RE = /^(?:(?:con|de|a|por|en)\s+lo|lo\s+que|con\s+que|de\s+que|a\s+que|para\s+que|por\s+que|sin\s+que|hasta\s+que|desde\s+que|antes\s+de|despu[eé]s\s+de|en\s+la|de\s+la|a\s+la|por\s+la|con\s+la|de\s+el|a\s+el|of\s+the|in\s+the|to\s+the|for\s+the|on\s+the|with\s+the|from\s+the|going\s+to|want\s+to|have\s+to)$/i;
const ST_ORPHAN_PREP_RE = /^(?:el|la|los|las|lo|un|una|de|del|a|al|en|con|por|para|sin|sobre|entre|hasta|y|e|o|u|ni|que|the|an?|of|to|in|on|at|for|with|from|by|as|or|and)$/i;
const ST_CONT_CONN_RE = /^(?:que|de|del|a|al|para|por|con|sin|como|cuando|porque|pero|sino|y|e|o|u|ni|donde|quien|cual|aunque|mientras|hasta|that|to|for|with|of|from|into|and|but|or|nor|because|when|where|while|who|which|as|if|than)$/i;
const ST_SPLIT_CONJ_RE = /^(?:y|e|pero|porque|cuando|como|donde|para|que|aunque|mientras|o|and|but|because|when|where|while|so|that|which|who|or|if)$/i;

function stNormWord(word) {
    return String(word || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, '');
}

function stNormalizePunctSpacing(txt = '') {
    return String(txt ?? '')
        .replace(/[\u200b-\u200d\ufeff]/g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s+([.,;:!?…])/g, '$1')
        .replace(/([¿¡])\s+/g, '$1')
        .replace(/\.{2,}/g, '…')
        .replace(/([,;:])\s*\1+/g, '$1')
        .trim();
}

function stExtractLeadingPunct(rawText = '') {
    const t = String(rawText ?? '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
    if (!t) return { leadPunct: '', rest: '' };
    const m = t.match(/^([.,;:!?…]+)\s*(.*)$/);
    if (!m) return { leadPunct: '', rest: stNormalizePunctSpacing(t.replace(/^[\-–—]+\s*/, '')) };
    return {
        leadPunct: m[1],
        rest: stNormalizePunctSpacing(m[2].replace(/^[.,;:!?…\-–—]+\s*/, ''))
    };
}

function stCapitalizeStart(txt = '') {
    const clean = String(txt || '').trim();
    if (!clean) return '';
    return clean.replace(/^([¿¡"'(\[«]*)([a-záéíóúüñ])/u, (_m, pfx, ch) => `${pfx}${ch.toUpperCase()}`);
}

function stSplitBalancedTwoLines(clean, maxLineChars) {
    if (!clean || clean.length <= maxLineChars) return clean ? [clean] : [];
    const words = clean.split(' ');
    if (words.length < 2) return [clean];

    const ideal = clean.length / 2;
    let bestIdx = -1;
    let bestScore = -Infinity;
    let leftLen = 0;

    for (let w = 0; w < words.length - 1; w++) {
        leftLen += (w > 0 ? 1 : 0) + words[w].length;
        const rightLen = clean.length - leftLen - 1;
        if (leftLen < 6 || rightLen < 4) continue;
        if (leftLen > maxLineChars + 2 || rightLen > maxLineChars + 2) continue;

        let score = -Math.abs(leftLen - ideal) * 1.1;
        if (leftLen <= maxLineChars && rightLen <= maxLineChars) score += 25;
        else score -= Math.max(0, Math.max(leftLen, rightLen) - maxLineChars) * 6;

        const wL = stNormWord(words[w]);
        const wR = stNormWord(words[w + 1]);
        const wPrev = w > 0 ? stNormWord(words[w - 1]) : '';
        const wNext = w + 2 < words.length ? stNormWord(words[w + 2]) : '';

        const minBalancedForPunct = Math.round(maxLineChars * 0.42);
        if (/[.!?…]$/.test(words[w])) score += leftLen >= minBalancedForPunct ? 32 : 6;
        else if (/[,;:]$/.test(words[w])) score += leftLen >= minBalancedForPunct ? 20 : 4;
        else if (ST_SPLIT_CONJ_RE.test(wR)) score += 12;

        if (ST_INSEPARABLE_PAIR_RE.test(`${wL} ${wR}`)) score -= 60;
        if (wL === 'lo' && wR === 'que' && /^(?:con|de|a|por|en)$/i.test(wPrev)) score -= 60;
        if (wR === 'lo' && wNext === 'que' && /^(?:con|de|a|por|en)$/i.test(wL)) score -= 60;
        if (!/[.,;:!?…]$/.test(words[w]) && ST_ORPHAN_PREP_RE.test(wL)) score -= 18;

        if (score > bestScore) {
            bestScore = score;
            bestIdx = w;
        }
    }

    if (bestIdx === -1) {
        let cur = 0;
        for (let w = 0; w < words.length - 1; w++) {
            cur += (w > 0 ? 1 : 0) + words[w].length;
            const rLen = clean.length - cur - 1;
            if (cur <= maxLineChars + 2 && rLen <= maxLineChars + 2) {
                bestIdx = w;
                if (cur >= Math.ceil(clean.length * 0.48)) break;
            }
        }
    }

    if (bestIdx < 0 || bestIdx >= words.length - 1) return null;
    return [words.slice(0, bestIdx + 1).join(' '), words.slice(bestIdx + 1).join(' ')];
}

/** Wrap a YouTube subtitle cue into at most 2 visually balanced lines, keeping compound connectors intact. */
function formatTraditionalTwoLines(text = '', maxLineChars = 42) {
    const clean = String(text ?? '')
        .replace(/\r?\n/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[.,;:!?…\-–—]+\s*/, '')
        .trim();
    if (!clean || clean.length <= maxLineChars) return clean;

    const directPair = stSplitBalancedTwoLines(clean, maxLineChars);
    if (directPair) return directPair.join('\n');

    const words = clean.split(' ');
    const lines = [];
    let idx = 0;
    const minPref = Math.max(8, Math.floor(maxLineChars * 0.45));

    while (idx < words.length) {
        const rem = words.slice(idx).join(' ');
        const pair = stSplitBalancedTwoLines(rem, maxLineChars);
        if (pair) {
            lines.push(...pair);
            break;
        }

        const remWords = words.length - idx;
        let bestW = -1;
        let bestScore = -Infinity;
        let accLen = 0;

        for (let w = 0; w < remWords - 1; w++) {
            const word = words[idx + w];
            accLen += (w > 0 ? 1 : 0) + word.length;
            if (accLen > maxLineChars) break;
            if (accLen < minPref) continue;

            const wL = stNormWord(word);
            const wR = stNormWord(words[idx + w + 1]);
            const wPrev = w > 0 ? stNormWord(words[idx + w - 1]) : '';
            const wNext = w + 2 < remWords ? stNormWord(words[idx + w + 2]) : '';

            let bonus = 0;
            if (/[.!?…]$/.test(word)) bonus += 32;
            else if (/[,;:]$/.test(word)) bonus += 20;
            else if (ST_SPLIT_CONJ_RE.test(wR)) bonus += 12;

            if (ST_INSEPARABLE_PAIR_RE.test(`${wL} ${wR}`)) bonus -= 60;
            if (wL === 'lo' && wR === 'que' && /^(?:con|de|a|por|en)$/i.test(wPrev)) bonus -= 60;
            if (wR === 'lo' && wNext === 'que' && /^(?:con|de|a|por|en)$/i.test(wL)) bonus -= 60;
            if (!/[.,;:!?…]$/.test(word) && ST_ORPHAN_PREP_RE.test(wL)) bonus -= 18;

            const score = accLen * 0.4 + bonus;
            if (score > bestScore) {
                bestScore = score;
                bestW = w;
            }
        }

        if (bestW === -1) {
            let cur = 0;
            for (let w = 0; w < remWords - 1; w++) {
                cur += (w > 0 ? 1 : 0) + words[idx + w].length;
                if (cur <= maxLineChars) bestW = w;
                else break;
            }
            if (bestW === -1) bestW = 0;
        }

        lines.push(words.slice(idx, idx + bestW + 1).join(' '));
        idx += bestW + 1;
    }

    const lastTwo = lines.length > 2 ? lines.slice(-2) : lines;
    return lastTwo.join('\n');
}

function splitLongTextToClauseStrings(text, maxChars = 72) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length <= maxChars) return clean ? [clean] : [];
    const words = clean.split(' ');
    const pieces = [];
    let idx = 0;
    while (idx < words.length) {
        const rem = words.slice(idx).join(' ');
        if (rem.length <= maxChars) {
            pieces.push(rem);
            break;
        }
        const remWords = words.length - idx;
        const numPieces = Math.max(2, Math.ceil(rem.length / Math.round(maxChars * 0.78)));
        const idealLen = rem.length / numPieces;
        let bestW = -1;
        let bestScore = -Infinity;
        let accLen = 0;
        for (let w = 0; w < remWords - 1; w++) {
            const word = words[idx + w];
            accLen += (w > 0 ? 1 : 0) + word.length;
            if (accLen > maxChars) break;
            if (accLen < Math.min(16, Math.floor(maxChars * 0.35))) continue;
            const leftOver = rem.length - accLen - 1;
            if (leftOver < 10) continue;
            const wL = stNormWord(word);
            const wR = stNormWord(words[idx + w + 1]);
            const distPenalty = Math.abs(accLen - Math.min(maxChars - 6, idealLen)) * 0.8;
            let bonus = 0;
            if (/[.!?…]$/.test(word)) bonus = 48;
            else if (/[,;:]$/.test(word)) bonus = 34;
            else if (ST_SPLIT_CONJ_RE.test(wR)) bonus = 16;
            if (ST_INSEPARABLE_PAIR_RE.test(`${wL} ${wR}`)) bonus -= 50;
            const score = bonus - distPenalty;
            if (score > bestScore) {
                bestScore = score;
                bestW = w;
            }
        }
        if (bestW === -1) {
            let cur = 0;
            for (let w = 0; w < remWords - 1; w++) {
                cur += (w > 0 ? 1 : 0) + words[idx + w].length;
                if (cur <= maxChars) bestW = w;
                else break;
            }
            if (bestW === -1) bestW = 0;
        }
        pieces.push(words.slice(idx, idx + bestW + 1).join(' '));
        idx += bestW + 1;
    }
    return pieces;
}

/** Real-time streaming cue segmenter that stitches orphan punctuation, coalesces short fragments, and wraps into 2 traditional lines. */
function createLiveTraditionalSegmenter({ maxCueChars = 76, maxLineChars = 42 } = {}) {
    let prevClause = '';
    let prevTs = 0;

    const reset = () => {
        prevClause = '';
        prevTs = 0;
    };

    const push = (rawText, { mode = 'final', leadPunct = '', nowMs = Date.now(), isShorts = false } = {}) => {
        const effMaxCue = isShorts ? Math.min(46, maxCueChars) : maxCueChars;
        const effMaxLine = isShorts ? Math.min(24, maxLineChars) : maxLineChars;
        const parsed = stExtractLeadingPunct(rawText || '');
        const mergedLeadPunct = String(leadPunct || parsed.leadPunct || '').trim();
        const rest = parsed.rest;

        if (mergedLeadPunct && prevClause && nowMs - prevTs <= 3500) {
            if (!/[.,;:!?…]$/.test(prevClause)) {
                prevClause += mergedLeadPunct[0];
            }
        }

        if (!rest) {
            return prevClause ? formatTraditionalTwoLines(prevClause, effMaxLine) : '';
        }

        let cleanRest = stNormalizePunctSpacing(rest);
        const isPrefix = Boolean(prevClause) && cleanRest.toLowerCase().startsWith(prevClause.toLowerCase());
        if (isPrefix) prevClause = '';

        if (!mergedLeadPunct && prevClause && nowMs - prevTs <= 1800 && /\.{1,3}$/.test(prevClause)) {
            const firstWord = stNormWord(cleanRest.split(/\s+/)[0] || '');
            const startsLower = /^[a-záéíóúñü]/.test(cleanRest);
            if (startsLower || (ST_CONT_CONN_RE.test(firstWord) && prevClause.length < 48)) {
                prevClause = prevClause.replace(/\.{1,3}$/, '');
                if (/^[A-ZÁÉÍÓÚÑÜ]/.test(cleanRest) && ST_CONT_CONN_RE.test(firstWord)) {
                    cleanRest = cleanRest[0].toLowerCase() + cleanRest.slice(1);
                }
            }
        }

        if (!prevClause || /[.!?…]$/.test(prevClause)) {
            cleanRest = stCapitalizeStart(cleanRest);
        }

        const isFinal = mode === 'final' || mode === 'cut';
        if (isFinal) {
            const pieces = cleanRest.length > effMaxCue ? splitLongTextToClauseStrings(cleanRest, effMaxCue) : [cleanRest];
            const firstPiece = pieces[0] || cleanRest;
            const recent = Boolean(prevClause) && nowMs - prevTs <= 2600;
            const prevWc = prevClause ? prevClause.split(/\s+/).length : 0;
            const prevEndsSent = /[.!?…]$/.test(prevClause);

            let activeText = pieces.length >= 2
                ? `${pieces[pieces.length - 2]} ${pieces[pieces.length - 1]}`
                : pieces[pieces.length - 1];
            if (pieces.length === 1 && recent) {
                const wholeCombined = stNormalizePunctSpacing(`${prevClause} ${firstPiece}`);
                if ((!prevEndsSent || prevClause.length <= 42 || prevWc <= 6) && wholeCombined.length <= effMaxCue) {
                    activeText = wholeCombined;
                } else {
                    const firstWc = firstPiece.split(/\s+/).length;
                    if (firstPiece.length < 42 || firstWc <= 6) {
                        const twoLines = formatTraditionalTwoLines(prevClause, effMaxLine).split('\n');
                        const prevTail = twoLines[twoLines.length - 1] || '';
                        const tailCombined = prevTail ? stNormalizePunctSpacing(`${prevTail} ${firstPiece}`) : firstPiece;
                        if (prevTail && tailCombined.length <= effMaxCue && tailCombined.length <= effMaxLine * 2 + 2) {
                            activeText = tailCombined;
                        }
                    }
                }
            }

            const formatted = formatTraditionalTwoLines(activeText, effMaxLine);
            prevClause = formatted.replace(/\n/g, ' ');
            prevTs = nowMs;
            return formatted;
        }

        const recentInterim = Boolean(prevClause) && nowMs - prevTs <= 2000;
        if (recentInterim && prevClause.length <= 36) {
            return formatTraditionalTwoLines(`${prevClause} ${cleanRest}`, effMaxLine);
        }
        if (recentInterim && cleanRest.length <= effMaxLine) {
            const prevLines = formatTraditionalTwoLines(prevClause, effMaxLine).split('\n');
            const prevBottom = prevLines[prevLines.length - 1] || '';
            if (prevBottom) {
                return `${prevBottom}\n${cleanRest}`;
            }
        }
        return formatTraditionalTwoLines(cleanRest, effMaxLine);
    };

    return { push, reset };
}

/** Break a long translated block into natural <= maxChars subtitle chunks proportional in time. */
function splitTranslatedTextIntoTimedChunks(start, end, text, maxChars = 76) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const safeEnd = end > start ? end : start + 4;
    const pieces = splitLongTextToClauseStrings(clean, maxChars);
    if (pieces.length <= 1) {
        return [{ start, end: safeEnd, text: pieces[0] || clean }];
    }

    const totalWeight = pieces.reduce((acc, p) => acc + Math.max(1, p.length), 0);
    const totalDur = safeEnd - start;
    const chunks = [];
    let cursor = start;
    for (let i = 0; i < pieces.length; i++) {
        const isLast = i === pieces.length - 1;
        const share = isLast ? (safeEnd - cursor) : totalDur * (Math.max(1, pieces[i].length) / totalWeight);
        const chunkEnd = isLast ? safeEnd : cursor + Math.max(0.4, share);
        chunks.push({ start: cursor, end: chunkEnd, text: pieces[i] });
        cursor = chunkEnd;
    }
    return chunks;
}

function parseGtxResponse(rawText) {
    const data = JSON.parse(rawText);
    if (Array.isArray(data?.sentences)) {
        return data.sentences.map(s => s?.trans || '').join('');
    }
    if (Array.isArray(data?.[0])) {
        return data[0].map(pair => pair?.[0] || '').join('');
    }
    return '';
}

async function requestTranslateHttp(url, opts, requestFn) {
    try {
        const res = await requestFn(url, opts);
        if (res?.status === 200 && res.text) return res;
        if (res?.status >= 400) return res;
    } catch {}
    if (typeof fetch === 'function') {
        try {
            const resp = await fetch(url, {
                method: opts.method || 'GET',
                headers: opts.headers,
                body: opts.body,
                credentials: 'omit'
            });
            return { status: resp.status, text: await resp.text() };
        } catch {}
    }
    return { status: 0, text: '' };
}

async function translateSingleViaClients5(text, sl, tl, requestFn) {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
    const res = await requestTranslateHttp(url, { method: 'GET', anonymous: true, timeout: 8000 }, requestFn);
    if (res?.status !== 200 || !res.text) return null;
    try {
        const parsed = JSON.parse(res.text);
        if (typeof parsed === 'string') return parsed.trim();
        if (Array.isArray(parsed)) {
            const first = parsed[0];
            if (typeof first === 'string') return first.trim();
            if (Array.isArray(first) && typeof first[0] === 'string') return first[0].trim();
        }
    } catch {}
    return null;
}

async function translateSingleViaMyMemory(text, sl, tl, requestFn) {
    const src = (!sl || sl === 'auto') ? 'autodetect' : sl;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${src}|${tl}`)}&de=${encodeURIComponent('supratube.ext.translator@gmail.com')}`;
    const res = await requestTranslateHttp(url, { method: 'GET', anonymous: true, timeout: 8000 }, requestFn);
    if (res?.status !== 200 || !res.text) return null;
    try {
        const parsed = JSON.parse(res.text);
        const translated = String(parsed?.responseData?.translatedText || '').trim();
        if (translated && !/MYMEMORY WARNING/i.test(translated)) return translated;
    } catch {}
    return null;
}

/** Translate an array of subtitle strings in batch via translate.googleapis.com (it/at/gtx, clients5 & MyMemory fallbacks). */
async function translateCueBatch({ texts, sourceLang = 'auto', targetLang = 'es', requestFn = gmRequest }) {
    if (!Array.isArray(texts) || !texts.length) return [];
    const normalized = texts.map(t => String(t || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim());
    const rawSl = String(sourceLang || '').trim().toLowerCase();
    const sl = (!rawSl || rawSl === 'auto') ? 'auto' : (normalizeBaseLang(rawSl) || 'auto');
    const tl = normalizeBaseLang(targetLang) || 'es';
    if (sl !== 'auto' && sl === tl) return normalized;

    for (const client of ['it', 'at', 'gtx']) {
        const batchUrl = `https://translate.googleapis.com/translate_a/single?client=${client}&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dj=1`;
        try {
            const res = await requestTranslateHttp(
                batchUrl,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                    body: `q=${encodeURIComponent(normalized.join('\n'))}`,
                    anonymous: true,
                    timeout: 10000
                },
                requestFn
            );
            if (res?.status === 200 && res.text) {
                const joined = parseGtxResponse(res.text);
                if (normalized.length === 1 && joined.trim()) {
                    return [joined.replace(/\s+/g, ' ').trim()];
                }
                const split = joined.split(/\r?\n/);
                if (split.length === normalized.length) {
                    return split.map((line, i) => line.trim() || normalized[i]);
                }
            }
        } catch {}
    }

    const out = [];
    for (let i = 0; i < normalized.length; i++) {
        const line = normalized[i];
        if (!line) {
            out.push('');
            continue;
        }
        const single =
            (await translateSingleViaClients5(line, sl, tl, requestFn).catch(() => null)) ||
            (await translateSingleViaMyMemory(line, sl, tl, requestFn).catch(() => null));
        out.push(single || line);
    }
    return out;
}

/** Fetch and parse transcript segments via YouTube's modern PAmodern_transcript_view panel. */
async function fetchTranscriptViaGetPanel(videoId, win) {
    if (!win || typeof win.fetch !== 'function') return [];
    const params = buildTranscriptPanelParams(videoId);
    if (!params) return [];
    const ctx = win.ytcfg?.get?.('INNERTUBE_CONTEXT') || {
        client: {
            clientName: 'WEB',
            clientVersion: win.ytcfg?.get?.('INNERTUBE_CONTEXT_CLIENT_VERSION') || '2.20261112.10.00'
        }
    };
    const headers = { 'Content-Type': 'application/json' };
    const clientName = win.ytcfg?.get?.('INNERTUBE_CONTEXT_CLIENT_NAME');
    const clientVer = win.ytcfg?.get?.('INNERTUBE_CONTEXT_CLIENT_VERSION');
    if (clientName) headers['X-YouTube-Client-Name'] = String(clientName);
    if (clientVer) headers['X-YouTube-Client-Version'] = String(clientVer);

    const resp = await win.fetch('/youtubei/v1/get_panel?prettyPrint=false', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ context: ctx, panelId: 'PAmodern_transcript_view', params })
    });
    if (!resp?.ok) return [];
    const data = typeof resp.json === 'function' ? await resp.json() : JSON.parse(await resp.text());
    return parseTranscriptPanelResponse(data);
}

function collectPerformanceTimedtextUrl(win, videoId) {
    try {
        const entries = win?.performance?.getEntriesByType?.('resource') || [];
        for (let i = entries.length - 1; i >= 0; i--) {
            const name = String(entries[i]?.name || '');
            if (!TIMEDTEXT_URL_RE.test(name)) continue;
            const parsed = new URL(name);
            if (parsed.searchParams.get('v') !== videoId) continue;
            if (!parsed.searchParams.has('pot')) continue;
            parsed.searchParams.delete('tlang');
            parsed.searchParams.set('fmt', 'json3');
            return parsed.toString();
        }
    } catch {}
    return '';
}

async function obtainRawSegmentsForVideo(videoId, win, opts = {}) {
    if (typeof __supratubeTdExports?.tdRecoverRawSubtitleCues === 'function') {
        try {
            return await __supratubeTdExports.tdRecoverRawSubtitleCues({
                videoId,
                userLang: opts.userLang || 'es',
                captionTracksHint: opts.captionTracks || [],
                doc: opts.doc || null,
                win,
                requestFn: opts.requestFn || gmRequest
            });
        } catch {}
    }

    const st = getTtState(win);
    const cachedOrigin = st.originCuesByVid.get(videoId);
    if (cachedOrigin?.cues?.length) {
        return { lang: cachedOrigin.lang, segments: cachedOrigin.cues, alreadyTranslated: false, audioLang: '', captionTracks: [] };
    }

    const rawUrl = st.rawUrlsByVid.get(videoId) || collectPerformanceTimedtextUrl(win, videoId);
    if (rawUrl && (!st.directBlockedByVid.has(videoId) || rawUrl.includes('pot=')) && typeof win?.fetch === 'function') {
        try {
            const resp = await win.fetch(rawUrl, { credentials: 'include' });
            if (resp?.ok) {
                const txt = await resp.text();
                const cues = parseTimedtextResponseText(txt);
                if (cues.length) {
                    const lang = normalizeBaseLang(new URL(rawUrl).searchParams.get('lang'));
                    st.originCuesByVid.set(videoId, { lang, cues, ts: Date.now() });
                    return { lang, segments: cues, alreadyTranslated: false, audioLang: '', captionTracks: [] };
                }
            }
        } catch {}
    }

    const panelSegs = await fetchTranscriptViaGetPanel(videoId, win).catch(() => []);
    return { lang: '', segments: panelSegs, alreadyTranslated: false, audioLang: '', captionTracks: [] };
}

function getActiveVideoIdSafe(player, win) {
    const urlVid = getVideoId(win?.location?.href || '') || '';
    const playerVid = player?.getVideoData?.()?.video_id || '';
    if (urlVid && playerVid && playerVid.startsWith(urlVid)) return playerVid;
    return urlVid || playerVid;
}

function isVideoStillActive(player, win, videoId) {
    if (!videoId) return false;
    const urlVid = getVideoId(win?.location?.href || '');
    const playerVid = player?.getVideoData?.()?.video_id || '';
    if (urlVid && urlVid === videoId) return true;
    if (playerVid && playerVid === videoId && (!urlVid || urlVid === videoId)) return true;
    return !urlVid && !playerVid;
}

function resolveActiveVideoElement(player, doc) {
    return (
        player?.querySelector?.('video.html5-main-video') ||
        player?.querySelector?.('video') ||
        doc?.querySelector?.('ytd-reel-video-renderer[is-active] video') ||
        doc?.querySelector?.('#shorts-player video') ||
        doc?.querySelector?.('video') ||
        null
    );
}

function hasVisibleNativeCaptions(player) {
    if (!player?.querySelectorAll) return false;
    if (player.getAttribute?.('data-supratube-ai-subs-active') === '1') return false;
    const nodes = player.querySelectorAll('.ytp-caption-segment');
    for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (el.getAttribute?.('data-supratube-seg') === '1') continue;
        if (String(el.textContent || '').trim()) return true;
    }
    return false;
}

const CAPTION_POS_STORAGE_KEY = 'supratube_caption_pos_v2';
const LEGACY_CAPTION_POS_KEY = 'supratube_caption_pos_v1';
const CORNER_BOX_ID = 'supratube-ai-corner-box';

const AI_LANG_LABELS = Object.freeze({
    es: 'Español',
    en: 'Inglés',
    ru: 'Ruso',
    zh: 'Chino',
    ja: 'Japonés',
    fr: 'Francés',
    de: 'Alemán',
    pt: 'Portugués',
    it: 'Italiano',
    ko: 'Coreano'
});

function formatAiCornerLangLabel(wantBase) {
    const base = normalizeBaseLang(wantBase) || 'es';
    if (base === 'none' || base === 'raw') return 'Transcripción IA (idioma original)';
    const name = AI_LANG_LABELS[base] || base.toUpperCase();
    return `${name} (generado automáticamente)`;
}

function purgeLegacyCaptionPos(win) {
    try { win?.localStorage?.removeItem?.(LEGACY_CAPTION_POS_KEY); } catch {}
}

function configureSegWrapperStyle(segEl, { isShorts = false, fontPx = 20, fontWeight = '400', align = 'center', interactive = false } = {}) {
    if (!segEl) return;
    segEl.__supratubeLineStyle = { isShorts, fontPx, fontWeight: String(fontWeight), align, interactive: Boolean(interactive) };
    if (!segEl.style) return;
    Object.assign(segEl.style, {
        display: 'inline-block',
        maxWidth: '100%',
        background: 'transparent',
        color: '#ffffff',
        fontFamily: '"YouTube Noto", Roboto, Arial, Helvetica, sans-serif',
        fontSize: `${fontPx}px`,
        fontWeight: String(fontWeight),
        lineHeight: '1.32',
        padding: '2px',
        border: '1px solid transparent',
        borderRadius: '0px',
        textShadow: 'none',
        textAlign: align,
        whiteSpace: 'normal',
        boxSizing: 'border-box',
        pointerEvents: interactive ? 'auto' : 'none',
        cursor: interactive ? 'grab' : 'default',
        boxDecorationBreak: '',
        WebkitBoxDecorationBreak: ''
    });
}

const YT_FALLBACK_GEAR_SVG_PATH =
    'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z';

/** Scrape and clone the live YouTube player's settings gear SVG (.ytp-settings-button svg), falling back to YouTube's gear path. */
function cloneYouTubeSettingsGearSvg(doc, player = null) {
    if (!doc) return null;
    const srcSvg =
        player?.querySelector?.('.ytp-settings-button svg') ||
        doc?.querySelector?.('.ytp-settings-button svg') ||
        null;
    let svgEl = null;
    if (srcSvg && typeof srcSvg.cloneNode === 'function') {
        svgEl = srcSvg.cloneNode(true);
        const uses = svgEl.querySelectorAll?.('use') || [];
        for (let i = 0; i < uses.length; i++) {
            try { uses[i].remove?.(); } catch {}
        }
        const descendants = svgEl.querySelectorAll?.('*') || [];
        for (let i = 0; i < descendants.length; i++) {
            const node = descendants[i];
            node.removeAttribute?.('id');
            const tag = String(node.tagName || '').toLowerCase();
            if (tag === 'title' || tag === 'desc') {
                try { node.remove?.(); } catch {}
                continue;
            }
            if (tag === 'path') {
                const curFill = node.getAttribute?.('fill');
                if (!curFill || curFill !== 'none') node.setAttribute?.('fill', '#ffffff');
            }
        }
    } else if (typeof doc.createElementNS === 'function' || typeof doc.createElement === 'function') {
        svgEl = createSvgNode(doc, 'svg', { viewBox: '0 0 24 24', fill: '#ffffff' });
        const pathEl = createSvgNode(doc, 'path', { d: YT_FALLBACK_GEAR_SVG_PATH, fill: '#ffffff' });
        svgEl.appendChild?.(pathEl);
    }
    if (!svgEl) return null;
    svgEl.removeAttribute?.('id');
    svgEl.setAttribute?.('class', 'supratube-yt-gear-icon');
    svgEl.setAttribute?.('aria-hidden', 'true');
    svgEl.setAttribute?.('width', '1.08em');
    svgEl.setAttribute?.('height', '1.08em');
    if (svgEl.style) {
        Object.assign(svgEl.style, {
            width: '1.08em',
            height: '1.08em',
            verticalAlign: '-0.17em',
            display: 'inline-block',
            margin: '0 0.08em',
            fill: '#ffffff',
            pointerEvents: 'none'
        });
    }
    return svgEl;
}

function setCaptionLineContent(lineSpan, lineText, doc, player = null) {
    if (!lineSpan) return;
    if (
        !lineText.includes('⚙') ||
        lineSpan.nodeType !== 1 ||
        typeof doc?.createTextNode !== 'function' ||
        typeof doc?.createElement !== 'function' ||
        typeof lineSpan.appendChild !== 'function'
    ) {
        if (lineSpan.textContent !== lineText) lineSpan.textContent = lineText;
        lineSpan.__supratubeRawText = lineText;
        return;
    }
    if (lineSpan.__supratubeRawText === lineText && lineSpan.querySelector?.('.supratube-yt-gear-icon')) {
        return;
    }
    while (lineSpan.firstChild && typeof lineSpan.removeChild === 'function') {
        lineSpan.removeChild(lineSpan.firstChild);
    }
    if (Array.isArray(lineSpan.children)) lineSpan.children.length = 0;
    const parts = lineText.split('⚙');
    for (let p = 0; p < parts.length; p++) {
        if (parts[p]) {
            lineSpan.appendChild(doc.createTextNode(parts[p]));
        }
        if (p < parts.length - 1) {
            const srGlyph = doc.createElement('span');
            if (srGlyph.style) {
                Object.assign(srGlyph.style, {
                    position: 'absolute',
                    width: '0px',
                    height: '0px',
                    fontSize: '0px',
                    opacity: '0',
                    overflow: 'hidden',
                    pointerEvents: 'none'
                });
            }
            srGlyph.textContent = '⚙';
            lineSpan.appendChild(srGlyph);
            const gearSvg = cloneYouTubeSettingsGearSvg(doc, player);
            if (gearSvg) lineSpan.appendChild(gearSvg);
        }
    }
    lineSpan.__supratubeRawText = lineText;
}

/** Render multiline caption text as flush stacked <span> rows with native YouTube square corners and upward roll-up support. */
function renderOverlayCaptionLines(segEl, text, doc, opts = {}) {
    if (!segEl) return segEl;
    const prev = segEl.__supratubeLineStyle || {};
    const cfg = {
        isShorts: opts.isShorts ?? prev.isShorts ?? false,
        fontPx: opts.fontPx ?? prev.fontPx ?? 20,
        fontWeight: String(opts.fontWeight ?? prev.fontWeight ?? (opts.isShorts ? '500' : '400')),
        align: opts.align ?? prev.align ?? 'center',
        interactive: opts.interactive ?? prev.interactive ?? false
    };
    configureSegWrapperStyle(segEl, cfg);

    const lines = String(text ?? '')
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean);
    if (!lines.length) {
        while (segEl.firstChild && typeof segEl.removeChild === 'function') {
            segEl.removeChild(segEl.firstChild);
        }
        if (Array.isArray(segEl.children)) segEl.children.length = 0;
        if (segEl.nodeType !== 1) segEl.textContent = '';
        segEl.__supratubePrevLines = [];
        segEl.__supratubeRollKey = '';
        return segEl;
    }

    const prevLines = Array.isArray(segEl.__supratubePrevLines) ? segEl.__supratubePrevLines : [];
    const prevRollKey = String(segEl.__supratubeRollKey || '');
    const nextRollKey = String(opts.rollKey || '');
    const promotedFromPrev = Boolean(
        prevLines.length >= 1 &&
        ((prevLines.length === 1 && lines[0] === prevLines[0]) ||
            (prevLines.length >= 2 &&
                lines[0] !== prevLines[0] &&
                prevLines[prevLines.length - 1] &&
                lines[0].startsWith(prevLines[prevLines.length - 1].slice(0, Math.min(10, prevLines[prevLines.length - 1].length)))))
    );
    const shouldAnimateRollUp = Boolean(
        lines.length >= 2 &&
        prevLines.length >= 1 &&
        ((nextRollKey && prevRollKey && nextRollKey !== prevRollKey && (prevLines.length === 1 || lines[0] !== prevLines[0])) || (!nextRollKey && promotedFromPrev))
    );

    const canReuseSpans = Boolean(
        segEl.nodeType === 1 &&
        segEl.children?.length === lines.length &&
        Array.from(segEl.children).every(c => c?.className === 'supratube-caption-row' && c.children?.[0]?.className === 'supratube-caption-line')
    );
    if (!canReuseSpans) {
        while (segEl.firstChild && typeof segEl.removeChild === 'function') {
            segEl.removeChild(segEl.firstChild);
        }
        if (Array.isArray(segEl.children)) segEl.children.length = 0;
    }

    const createEl = typeof doc?.createElement === 'function' ? tag => doc.createElement(tag) : null;
    for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        const radius = '0px';

        if (canReuseSpans) {
            const rowSpan = segEl.children[i];
            const lineSpan = rowSpan.children[0];
            if (rowSpan.style) {
                rowSpan.style.textAlign = cfg.align;
                rowSpan.style.lineHeight = '1.32';
            }
            setCaptionLineContent(lineSpan, lineText, doc, opts.player);
            if (lineSpan.style) {
                lineSpan.style.display = 'inline';
                lineSpan.style.fontSize = `${cfg.fontPx}px`;
                lineSpan.style.fontWeight = cfg.fontWeight;
                lineSpan.style.lineHeight = '1.32';
                lineSpan.style.borderRadius = radius;
                lineSpan.style.boxDecorationBreak = 'clone';
                lineSpan.style.WebkitBoxDecorationBreak = 'clone';
            }
        } else if (createEl) {
            const rowSpan = createEl('span');
            rowSpan.className = 'supratube-caption-row';
            if (rowSpan.style) {
                Object.assign(rowSpan.style, {
                    display: 'block',
                    background: 'transparent',
                    textAlign: cfg.align,
                    lineHeight: '1.32',
                    margin: '0px',
                    padding: '0px'
                });
            }
            const lineSpan = createEl('span');
            lineSpan.className = 'supratube-caption-line';
            if (lineSpan.style) {
                Object.assign(lineSpan.style, {
                    display: 'inline',
                    background: 'rgba(8, 8, 8, 0.75)',
                    color: '#ffffff',
                    fontFamily: '"YouTube Noto", Roboto, Arial, Helvetica, sans-serif',
                    fontSize: `${cfg.fontPx}px`,
                    fontWeight: cfg.fontWeight,
                    lineHeight: '1.32',
                    padding: '0.06em 0.32em',
                    margin: '0px',
                    borderRadius: radius,
                    boxDecorationBreak: 'clone',
                    WebkitBoxDecorationBreak: 'clone',
                    textShadow: cfg.isShorts ? '0 1px 2px rgba(0, 0, 0, 0.85)' : 'none',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word'
                });
            }
            setCaptionLineContent(lineSpan, lineText, doc, opts.player);
            rowSpan.appendChild?.(lineSpan);
            if (i > 0 && typeof doc?.createTextNode === 'function') {
                segEl.appendChild?.(doc.createTextNode('\n'));
            }
            segEl.appendChild?.(rowSpan);
        }
    }

    if (segEl.nodeType !== 1) {
        segEl.textContent = lines.join('\n');
    }
    segEl.__supratubePrevLines = lines;
    segEl.__supratubeRollKey = nextRollKey;
    if (shouldAnimateRollUp && typeof segEl.animate === 'function') {
        try {
            segEl.animate(
                [{ transform: 'translateY(1.32em)' }, { transform: 'translateY(0)' }],
                { duration: 155, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
            );
        } catch {}
    }
    return segEl;
}

function ensureAiCornerBox(player, doc, win) {
    if (!player || !doc) return null;
    let box = player.querySelector?.(`#${CORNER_BOX_ID}`) || doc.getElementById?.(CORNER_BOX_ID);
    if (!box) {
        box = doc.createElement('div');
        box.id = CORNER_BOX_ID;
        box.setAttribute('data-supratube-corner-banner', '1');
        const span = doc.createElement('span');
        span.className = 'supratube-corner-segment';
        box.appendChild(span);
        player.appendChild?.(box);
    } else if (
        (box.parentElement && box.parentElement !== player) ||
        (box.parentNode && box.parentNode !== player)
    ) {
        player.appendChild?.(box);
    }
    const isShorts = Boolean(player.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
    const cw = Number(player.clientWidth) || (isShorts ? 380 : 900);
    const fontPx = Math.round(Math.max(isShorts ? 14 : 13, Math.min(isShorts ? 18 : 22, cw * (isShorts ? 0.042 : 0.019))));
    Object.assign(box.style, {
        position: 'absolute',
        left: isShorts ? '5%' : '5.5%',
        top: isShorts ? '11%' : '7.5%',
        right: 'auto',
        bottom: 'auto',
        maxWidth: isShorts ? '86%' : '72%',
        zIndex: '201',
        pointerEvents: 'none',
        userSelect: 'none',
        textAlign: 'left'
    });
    const segEl = box.children?.[0];
    if (segEl) {
        configureSegWrapperStyle(segEl, { isShorts, fontPx, fontWeight: '400', align: 'left', interactive: false });
    }
    return box;
}

function showAiCornerBanner(player, doc, win, { langLabel, subLine = 'Haz clic en ⚙ para acceder a la configuración.', autoFadeMs = 4200 } = {}) {
    const ctrl = getFallbackCtrl(win);
    const box = ensureAiCornerBox(player, doc, win);
    if (!box) return null;
    const span = box.children?.[0];
    const line1 = String(langLabel || 'Español (generado automáticamente)').trim();
    const line2 = String(subLine || '').trim();
    const text = line2 ? `${line1}\n${line2}` : line1;
    if (span) renderOverlayCaptionLines(span, text, doc, { align: 'left', fontWeight: '400', interactive: false, player });
    box.style.display = 'block';
    clearTimeout(ctrl.cornerTimer);
    ctrl.cornerTimer = null;
    const effectiveFadeMs = autoFadeMs > 0 ? autoFadeMs : 8000;
    ctrl.cornerTimer = setTimeout(() => {
        const el = doc?.getElementById?.(CORNER_BOX_ID);
        if (el?.style) el.style.display = 'none';
    }, effectiveFadeMs);
    if (typeof ctrl.cornerTimer?.unref === 'function') ctrl.cornerTimer.unref();
    return box;
}

function resolveAsrEngineChoice(raw, nativeLang = '') {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean || clean === 'auto') return pickBestAsrEngineForLang(nativeLang);
    if (clean === 'large-v3' || clean === 'largev3' || clean === 'large') return 'large-v3';
    if (clean === 'large-v2' || clean === 'largev2') return 'large-v2';
    if (clean === 'medium') return 'medium';
    if (clean === 'parakeet') return 'parakeet';
    if (clean === 'small' || clean === 'whisper') return 'small';
    if (clean === 'base') return 'base';
    if (clean === 'tiny') return 'tiny';
    return 'turbo';
}

/** Human-readable display label for the selected local ASR engine. */
function formatAsrEngineLabel(raw) {
    const engine = resolveAsrEngineChoice(raw);
    if (engine === 'large-v3') return 'Whisper Large v3';
    if (engine === 'large-v2') return 'Whisper Large v2';
    if (engine === 'medium') return 'Whisper Medium';
    if (engine === 'parakeet') return 'Parakeet v3';
    if (engine === 'small') return 'Whisper Small';
    if (engine === 'base') return 'Whisper Base';
    if (engine === 'tiny') return 'Whisper Tiny';
    return 'Whisper Turbo';
}

function readPreferredAsrEngine(doc, nativeLang = '') {
    try {
        const raw = doc?.documentElement?.dataset?.supratubeSettings;
        if (raw) {
            const parsed = JSON.parse(raw);
            return resolveAsrEngineChoice(parsed?.asrEngine, nativeLang);
        }
    } catch {}
    return resolveAsrEngineChoice('auto', nativeLang);
}

function readPreferredAiAudioLang(doc) {
    try {
        const raw = doc?.documentElement?.dataset?.supratubeSettings;
        if (raw) {
            const parsed = JSON.parse(raw);
            const clean = String(parsed?.aiAudioLang || '').trim().toLowerCase().split(/[-_]/)[0];
            if (['es', 'en', 'ru', 'zh', 'ja'].includes(clean)) return clean;
        }
    } catch {}
    return 'auto';
}

/** Resolve whether AI transcription should be translated and to which target language ('none' + 'raw' when disabled). */
function resolveAiTranslatePrefs(doc, { aiTranslate = undefined, aiTranslateLang = '', userLang = 'es' } = {}) {
    let stored = null;
    try {
        const raw = doc?.documentElement?.dataset?.supratubeSettings;
        if (raw) stored = JSON.parse(raw);
    } catch {}

    const translateEnabled = typeof aiTranslate === 'boolean'
        ? aiTranslate
        : (stored && typeof stored.aiTranslate === 'boolean' ? stored.aiTranslate : true);

    const rawLang = String(aiTranslateLang || stored?.aiTranslateLang || 'auto').trim().toLowerCase().split(/[-_]/)[0];
    const translateLang = ['auto', 'es', 'ru', 'en', 'zh', 'ja'].includes(rawLang) ? rawLang : 'auto';
    const baseUser = normalizeBaseLang(userLang) || 'es';

    if (!translateEnabled) {
        return {
            translateEnabled: false,
            translateLang,
            targetLang: 'none',
            cacheTag: 'raw'
        };
    }

    const targetLang = translateLang === 'auto' ? baseUser : translateLang;
    return {
        translateEnabled: true,
        translateLang,
        targetLang,
        cacheTag: targetLang
    };
}

function loadSavedCaptionPos(win, isShorts) {
    purgeLegacyCaptionPos(win);
    try {
        const raw = win?.localStorage?.getItem?.(CAPTION_POS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const slot = parsed?.[isShorts ? 'shorts' : 'watch'];
        if (!slot || typeof slot.leftPct !== 'number' || typeof slot.topPct !== 'number') return null;
        if (!Number.isFinite(slot.leftPct) || !Number.isFinite(slot.topPct)) return null;
        return {
            leftPct: Math.min(0.95, Math.max(0.01, slot.leftPct)),
            topPct: Math.min(0.95, Math.max(0.01, slot.topPct))
        };
    } catch {
        return null;
    }
}

function saveCaptionPos(win, isShorts, pos) {
    try {
        const st = win?.localStorage;
        if (!st || typeof st.setItem !== 'function') return;
        let all = {};
        try {
            all = JSON.parse(st.getItem(CAPTION_POS_STORAGE_KEY) || '{}') || {};
        } catch {
            all = {};
        }
        const key = isShorts ? 'shorts' : 'watch';
        if (pos) all[key] = pos;
        else delete all[key];
        st.setItem(CAPTION_POS_STORAGE_KEY, JSON.stringify(all));
    } catch {}
}

function applyBoxPositionStyle(box, player, isShorts, savedPos) {
    if (!box?.style) return;
    if (savedPos) {
        box.style.width = 'max-content';
        box.style.right = 'auto';
        box.style.maxWidth = isShorts ? '92%' : '84%';
        box.style.pointerEvents = 'auto';
        const pw = Number(player?.clientWidth) || Number(player?.getBoundingClientRect?.()?.width) || 0;
        const ph = Number(player?.clientHeight) || Number(player?.getBoundingClientRect?.()?.height) || 0;
        if (pw > 0 && ph > 0) {
            const bw = Number(box.offsetWidth) || Number(box.getBoundingClientRect?.()?.width) || 0;
            const bh = Number(box.offsetHeight) || Number(box.getBoundingClientRect?.()?.height) || 0;
            const maxL = Math.max(4, pw - bw - 4);
            const maxT = Math.max(4, ph - bh - 4);
            const leftPx = Math.max(4, Math.min(maxL, Math.round(savedPos.leftPct * pw)));
            const topPx = Math.max(4, Math.min(maxT, Math.round(savedPos.topPct * ph)));
            box.style.left = `${leftPx}px`;
            box.style.top = `${topPx}px`;
        } else {
            box.style.left = `${(savedPos.leftPct * 100).toFixed(2)}%`;
            box.style.top = `${(savedPos.topPct * 100).toFixed(2)}%`;
        }
        box.style.bottom = 'auto';
        box.style.transform = 'none';
        box.setAttribute?.('data-supratube-custom-pos', '1');
        return;
    }
    box.style.left = isShorts ? '4%' : '8%';
    box.style.right = isShorts ? '4%' : '8%';
    box.style.width = isShorts ? '92%' : '84%';
    box.style.maxWidth = isShorts ? '92%' : '84%';
    box.style.top = 'auto';
    box.style.bottom = isShorts ? '18%' : '9.5%';
    box.style.transform = 'none';
    box.style.textAlign = 'center';
    box.style.pointerEvents = 'none';
    box.removeAttribute?.('data-supratube-custom-pos');
}

function reclampFallbackBoxPosition(box, player, doc, win) {
    if (!box || box.getAttribute?.('data-supratube-custom-pos') !== '1') return;
    const isShorts = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
    const pw = Number(player?.clientWidth) || Number(player?.getBoundingClientRect?.()?.width) || 0;
    const ph = Number(player?.clientHeight) || Number(player?.getBoundingClientRect?.()?.height) || 0;
    if (pw <= 0 || ph <= 0) {
        const saved = loadSavedCaptionPos(win, isShorts);
        if (saved) applyBoxPositionStyle(box, player, isShorts, saved);
        return;
    }
    const bw = Number(box.offsetWidth) || Number(box.getBoundingClientRect?.()?.width) || 0;
    const bh = Number(box.offsetHeight) || Number(box.getBoundingClientRect?.()?.height) || 0;
    const curL = parseFloat(box.style.left);
    const curT = parseFloat(box.style.top);
    if (Number.isFinite(curL) && Number.isFinite(curT)) {
        const maxL = Math.max(4, pw - bw - 4);
        const maxT = Math.max(4, ph - bh - 4);
        box.style.left = `${Math.max(4, Math.min(maxL, curL))}px`;
        box.style.top = `${Math.max(4, Math.min(maxT, curT))}px`;
    }
}

function bindFallbackBoxDrag(box, player, doc, win) {
    if (!box || typeof box.addEventListener !== 'function') return;
    if (box.getAttribute?.('data-supratube-drag-bound') === '1') return;
    box.setAttribute?.('data-supratube-drag-bound', '1');

    let drag = null;
    const moveTarget = (win && typeof win.addEventListener === 'function')
        ? win
        : (doc && typeof doc.addEventListener === 'function' ? doc : box);

    const setFrameVisible = (active, strong = false) => {
        const targetEl = box.children?.[0] || box;
        if (!targetEl?.style) return;
        targetEl.style.border = active
            ? `1px solid rgba(255, 255, 255, ${strong ? '0.65' : '0.35'})`
            : '1px solid transparent';
    };

    const setCursor = value => {
        if (box.children?.[0]?.style) box.children[0].style.cursor = value;
        if (box.style) box.style.cursor = value;
    };

    const onMove = ev => {
        if (!drag) return;
        const cx = Number(ev?.clientX);
        const cy = Number(ev?.clientY);
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
        const dx = cx - drag.startX;
        const dy = cy - drag.startY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
        const isShorts = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
        const nextLeft = Math.max(4, Math.min(drag.maxL, Math.round(drag.origLeft + dx)));
        const nextTop = Math.max(4, Math.min(drag.maxT, Math.round(drag.origTop + dy)));
        drag.curLeft = nextLeft;
        drag.curTop = nextTop;
        box.style.width = 'max-content';
        box.style.right = 'auto';
        box.style.maxWidth = isShorts ? '92%' : '84%';
        box.style.pointerEvents = 'auto';
        box.style.left = `${nextLeft}px`;
        box.style.top = `${nextTop}px`;
        box.style.bottom = 'auto';
        box.style.transform = 'none';
        setCursor('grabbing');
        box.setAttribute?.('data-supratube-custom-pos', '1');
        ev.stopPropagation?.();
    };

    const onEnd = ev => {
        if (!drag) return;
        const finished = drag;
        drag = null;
        moveTarget.removeEventListener?.('pointermove', onMove, true);
        moveTarget.removeEventListener?.('mousemove', onMove, true);
        moveTarget.removeEventListener?.('pointerup', onEnd, true);
        moveTarget.removeEventListener?.('pointercancel', onEnd, true);
        moveTarget.removeEventListener?.('mouseup', onEnd, true);
        setCursor('grab');
        setFrameVisible(false, false);
        if (ev?.pointerId != null) {
            try { box.releasePointerCapture?.(ev.pointerId); } catch {}
        }
        if (finished.moved && finished.pw > 0 && finished.ph > 0) {
            const isShorts = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
            saveCaptionPos(win, isShorts, {
                leftPct: Math.min(0.95, Math.max(0.01, finished.curLeft / finished.pw)),
                topPct: Math.min(0.95, Math.max(0.01, finished.curTop / finished.ph))
            });
        }
        ev?.stopPropagation?.();
    };

    const onStart = ev => {
        if (drag) return;
        if (ev?.button !== undefined && ev.button !== 0) return;
        const cx = Number(ev?.clientX);
        const cy = Number(ev?.clientY);
        ev?.stopPropagation?.();
        ev?.preventDefault?.();
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;

        const pRect = player?.getBoundingClientRect?.();
        const segRect = box.children?.[0]?.getBoundingClientRect?.();
        const bRect = (segRect && Number(segRect.width) > 0) ? segRect : box.getBoundingClientRect?.();
        const pw = Number(pRect?.width) || Number(player?.clientWidth) || 0;
        const ph = Number(pRect?.height) || Number(player?.clientHeight) || 0;
        const bw = Number(bRect?.width) || Number(box.offsetWidth) || 0;
        const bh = Number(bRect?.height) || Number(box.offsetHeight) || 0;
        const origLeft = (pRect && bRect)
            ? (bRect.left - pRect.left)
            : (parseFloat(box.style.left) || Math.max(4, (pw - bw) / 2));
        const origTop = (pRect && bRect)
            ? (bRect.top - pRect.top)
            : (parseFloat(box.style.top) || Math.max(4, ph - bh - 48));

        drag = {
            startX: cx,
            startY: cy,
            origLeft,
            origTop,
            curLeft: origLeft,
            curTop: origTop,
            pw,
            ph,
            maxL: Math.max(4, pw > 0 ? pw - bw - 4 : origLeft + 800),
            maxT: Math.max(4, ph > 0 ? ph - bh - 4 : origTop + 600),
            moved: false
        };
        setCursor('grabbing');
        setFrameVisible(true, true);
        if (ev?.pointerId != null) {
            try { box.setPointerCapture?.(ev.pointerId); } catch {}
        }
        moveTarget.addEventListener?.('pointermove', onMove, true);
        moveTarget.addEventListener?.('mousemove', onMove, true);
        moveTarget.addEventListener?.('pointerup', onEnd, true);
        moveTarget.addEventListener?.('pointercancel', onEnd, true);
        moveTarget.addEventListener?.('mouseup', onEnd, true);
    };

    box.addEventListener('pointerenter', () => { if (!drag) setFrameVisible(true, false); });
    box.addEventListener('mouseenter', () => { if (!drag) setFrameVisible(true, false); });
    box.addEventListener('pointerleave', () => { if (!drag) setFrameVisible(false, false); });
    box.addEventListener('mouseleave', () => { if (!drag) setFrameVisible(false, false); });
    box.addEventListener('pointerdown', onStart);
    box.addEventListener('mousedown', onStart);
    box.addEventListener('touchstart', ev => { ev?.stopPropagation?.(); }, { passive: true });
    box.addEventListener('click', ev => { ev?.stopPropagation?.(); });
    box.addEventListener('dblclick', ev => {
        ev?.stopPropagation?.();
        ev?.preventDefault?.();
        const isShorts = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
        saveCaptionPos(win, isShorts, null);
        applyBoxPositionStyle(box, player, isShorts, null);
    });
}

function ensureFallbackBox(player, doc, win) {
    if (!player || !doc) return null;
    let box = player.querySelector?.(`#${FALLBACK_BOX_ID}`) || doc.getElementById?.(FALLBACK_BOX_ID);
    if (!box) {
        box = doc.createElement('div');
        box.id = FALLBACK_BOX_ID;
        box.setAttribute('data-supratube-captions', '1');
        const span = doc.createElement('span');
        span.className = 'supratube-caption-segment';
        span.setAttribute('data-supratube-seg', '1');
        box.appendChild(span);
        player.appendChild?.(box);
    } else if (
        (box.parentElement && box.parentElement !== player) ||
        (box.parentNode && box.parentNode !== player)
    ) {
        player.appendChild?.(box);
    }
    const isShorts = Boolean(player.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
    const cw = Number(player.clientWidth) || (isShorts ? 380 : 900);
    const fontPx = isShorts
        ? Math.round(Math.max(16, Math.min(20, cw * 0.044)))
        : Math.round(Math.max(16, Math.min(30, cw * 0.024)));
    Object.assign(box.style, {
        position: 'absolute',
        overflow: 'hidden',
        zIndex: '200',
        background: 'transparent',
        userSelect: 'none',
        touchAction: 'none',
        border: 'none',
        borderRadius: '0px',
        padding: '0px',
        boxSizing: 'border-box',
        textAlign: 'center'
    });
    if (box.getAttribute?.('data-supratube-custom-pos') !== '1') {
        const savedPos = loadSavedCaptionPos(win, isShorts);
        applyBoxPositionStyle(box, player, isShorts, savedPos);
    } else {
        box.style.width = 'max-content';
        box.style.right = 'auto';
        box.style.maxWidth = isShorts ? '92%' : '84%';
        box.style.pointerEvents = 'auto';
    }
    bindFallbackBoxDrag(box, player, doc, win);
    const segEl = box.children?.[0];
    if (segEl) {
        configureSegWrapperStyle(segEl, {
            isShorts,
            fontPx,
            fontWeight: isShorts ? '500' : '400',
            align: 'center',
            interactive: true
        });
    }
    return box;
}

const CC_ACTIVE_STYLE_ID = 'supratube-cc-active-style';
const SHORTS_CAPTION_STYLE_ID = 'supratube-shorts-caption-style';
const FILLED_CC_SVG_PATH =
    'M21 3H3C2.46 3 1.96 3.21 1.58 3.58C1.21 3.96 1 4.46 1 5V19C1 19.53 1.21 20.03 1.58 20.41C1.96 20.78 2.46 21 3 21H21C21.53 21 22.03 20.78 22.41 20.41C22.78 20.03 23 19.53 23 19V5C23 4.46 22.78 3.96 22.41 3.58C22.03 3.21 21.53 3 21 3ZM6 11H8C8.26 11 8.51 11.10 8.70 11.29C8.89 11.48 9 11.73 9 12C9 12.26 8.89 12.51 8.70 12.70C8.51 12.89 8.26 13 8 13H6C5.73 13 5.48 12.89 5.29 12.70C5.10 12.51 5 12.26 5 12C5 11.73 5.10 11.48 5.29 11.29C5.48 11.10 5.73 11 6 11ZM12 11H18C18.26 11 18.51 11.10 18.70 11.29C18.89 11.48 19 11.73 19 12C19 12.26 18.89 12.51 18.70 12.70C18.51 12.89 18.26 13 18 13H12C11.73 13 11.48 12.89 11.29 12.70C11.10 12.51 11 12.26 11 12C11 11.73 11.10 11.48 11.29 11.29C11.48 11.10 11.73 11 12 11ZM16 15H18C18.26 15 18.51 15.10 18.70 15.29C18.89 15.48 19 15.73 19 16C19 16.26 18.89 16.51 18.70 16.70C18.51 16.89 18.26 17 18 17H16C15.73 17 15.48 16.89 15.29 16.70C15.10 16.51 15 16.26 15 16C15 15.73 15.10 15.48 15.29 15.29C15.48 15.10 15.73 15 16 15ZM6 15H12C12.26 15 12.51 15.10 12.70 15.29C12.89 15.48 13 15.73 13 16C13 16.26 12.89 16.51 12.70 16.70C12.51 16.89 12.26 17 12 17H6C5.73 17 5.48 16.89 5.29 16.70C5.10 16.51 5 16.26 5 16C5 15.73 5.10 15.48 5.29 15.29C5.48 15.10 5.73 15 6 15Z';
const CC_TRACKED_ATTRS = ['aria-pressed', 'aria-disabled', 'aria-label', 'data-tooltip-title', 'data-title-no-tooltip'];

function ensureDocStyle(doc, id, css) {
    if (!doc?.createElement || !id) return;
    const existing = doc.getElementById?.(id);
    if (existing) {
        if (existing.textContent !== css) existing.textContent = css;
        return;
    }
    const target = doc.head || doc.documentElement;
    if (!target?.appendChild) return;
    const style = doc.createElement('style');
    style.id = id;
    style.textContent = css;
    target.appendChild(style);
}

function ensureCcActiveStyle(doc) {
    ensureDocStyle(doc, CC_ACTIVE_STYLE_ID, [
        '.ytp-subtitles-button[data-supratube-cc-active="1"] { opacity: 1 !important; pointer-events: auto !important; cursor: pointer !important; color: #fff !important; }',
        '.ytp-subtitles-button[data-supratube-cc-active="1"] .ytp-subtitles-button-icon, .ytp-subtitles-button[data-supratube-cc-active="1"] svg, .ytp-subtitles-button[data-supratube-cc-active="1"] path { opacity: 1 !important; fill-opacity: 1 !important; }'
    ].join('\n'));
}

function ensureShortsCaptionStyle(doc) {
    ensureDocStyle(doc, SHORTS_CAPTION_STYLE_ID, [
        '#shorts-player .caption-window, ytd-reel-video-renderer .caption-window, ytd-shorts .caption-window {',
        '    left: 50% !important;',
        '    right: auto !important;',
        '    margin-left: 0 !important;',
        '    margin-right: 0 !important;',
        '    transform: translateX(-50%) !important;',
        '    width: 92% !important;',
        '    max-width: 92% !important;',
        '    text-align: center !important;',
        '    box-sizing: border-box !important;',
        '}',
        '#shorts-player .caption-window .captions-text, ytd-reel-video-renderer .caption-window .captions-text, ytd-shorts .caption-window .captions-text,',
        '#shorts-player .caption-visual-line, ytd-reel-video-renderer .caption-visual-line, ytd-shorts .caption-visual-line {',
        '    display: block !important;',
        '    text-align: center !important;',
        '    white-space: normal !important;',
        '}',
        '#shorts-player .ytp-caption-segment, ytd-reel-video-renderer .ytp-caption-segment, ytd-shorts .ytp-caption-segment {',
        '    display: inline !important;',
        '    box-decoration-break: clone !important;',
        '    -webkit-box-decoration-break: clone !important;',
        '    font-size: clamp(18px, 1.55vw, 21px) !important;',
        '    line-height: 1.28 !important;',
        '    padding: 2px 7px !important;',
        '    font-weight: 600 !important;',
        '    white-space: normal !important;',
        '}'
    ].join('\n'));
}

const IA_CC_BTN_ID = 'supratube-ia-cc-btn';
const IA_CC_STYLE_ID = 'supratube-ia-cc-style';
const IA_TOOLTIP_ID = 'supratube-ia-tooltip';
const IA_SHORTCUT_KEY = 'a';
const SVG_NS = 'http://www.w3.org/2000/svg';
const IA_GLYPHS_PATH = 'M6.8 7.8H8.8V16.2H6.8ZM13 7.8H15L17.2 16.2H15.3L14.8 14.3H13.2L12.7 16.2H10.8ZM14 9.6L13.45 12.7H14.55Z';
const IA_OUTLINE_BOX_PATH = 'M4.5 4H19.5A2.5 2.5 0 0 1 22 6.5V17.5A2.5 2.5 0 0 1 19.5 20H4.5A2.5 2.5 0 0 1 2 17.5V6.5A2.5 2.5 0 0 1 4.5 4Z';
const IA_FILLED_CUTOUT_PATH = `M3.5 3H20.5A2.5 2.5 0 0 1 23 5.5V18.5A2.5 2.5 0 0 1 20.5 21H3.5A2.5 2.5 0 0 1 1 18.5V5.5A2.5 2.5 0 0 1 3.5 3Z ${IA_GLYPHS_PATH}`;

function ensureIaButtonStyle(doc) {
    ensureDocStyle(doc, IA_CC_STYLE_ID, [
        '.supratube-ia-cc-btn { position: relative !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; opacity: 0.92 !important; color: #fff !important; cursor: pointer !important; vertical-align: middle !important; }',
        '.supratube-ia-cc-btn:hover, .supratube-ia-cc-btn[data-active="1"] { opacity: 1 !important; }',
        '.supratube-ia-cc-btn::after { content: "" !important; position: absolute !important; left: 50% !important; bottom: 6px !important; transform: translateX(-50%) scaleX(0) !important; width: 22px !important; height: 3px !important; border-radius: 1.5px !important; background-color: #f00 !important; opacity: 0 !important; pointer-events: none !important; transition: transform 0.14s ease, opacity 0.14s ease !important; }',
        '.supratube-ia-cc-btn[data-active="1"]::after { transform: translateX(-50%) scaleX(1) !important; opacity: 1 !important; }',
        '.supratube-ia-cc-btn .ytp-subtitles-button-icon { display: inline-flex; align-items: center; justify-content: center; }',
        '.supratube-ia-tooltip { position: absolute !important; z-index: 2002 !important; pointer-events: none !important; display: none; align-items: center; gap: 6px; background: rgba(28, 28, 28, 0.72); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); color: #fff; font-family: "YouTube Sans", "YouTube Noto", Roboto, Arial, Helvetica, sans-serif; font-size: 12px; font-weight: 500; line-height: 16px; padding: 5px 10px 5px 11px; border-radius: 18px; white-space: nowrap; box-shadow: none; user-select: none; }',
        '.supratube-ia-tooltip[data-visible="1"] { display: inline-flex !important; }',
        '.supratube-ia-tooltip-key { display: inline-flex; align-items: center; justify-content: center; padding: 0 4.5px; min-width: 16px; height: 16px; border-radius: 4px; background: transparent; border: 1px solid rgba(255, 255, 255, 0.38); color: rgba(255, 255, 255, 0.92); font-size: 11px; font-weight: 500; line-height: 1; box-sizing: border-box; }',
        '[data-supratube-ai-subs-active="1"] .ytp-caption-window-container,',
        'html[data-supratube-ai-subs-active="1"] #shorts-player .ytp-caption-window-container,',
        'html[data-supratube-ai-subs-active="1"] #movie_player .ytp-caption-window-container { display: none !important; visibility: hidden !important; opacity: 0 !important; }',
        '[data-supratube-ai-subs-active="1"] .ytp-subtitles-button::after, html[data-supratube-ai-subs-active="1"] .ytp-subtitles-button::after { display: none !important; opacity: 0 !important; }'
    ].join('\n'));
}

function createSvgNode(doc, tag, attrs = {}) {
    const el = typeof doc.createElementNS === 'function' ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute?.(k, String(v));
    }
    return el;
}

function renderIaButtonIcon(btn, doc, active) {
    if (!btn || !doc) return;
    let wrap = btn.querySelector?.('.ytp-subtitles-button-icon');
    if (!wrap) {
        wrap = doc.createElement('div');
        wrap.className = 'ytp-subtitles-button-icon';
        btn.appendChild?.(wrap);
    }
    wrap.setAttribute?.('fill-opacity', '1');
    let svg = wrap.querySelector?.('svg');
    if (!svg) {
        svg = createSvgNode(doc, 'svg', { fill: 'none', height: 24, viewBox: '0 0 24 24', width: 24 });
        wrap.appendChild?.(svg);
    }

    const modeKey = active ? '1' : '0';
    if (svg.getAttribute?.('data-ia-mode') === modeKey) return;
    svg.setAttribute?.('data-ia-mode', modeKey);
    svg.replaceChildren?.();

    if (active) {
        svg.appendChild?.(createSvgNode(doc, 'path', {
            d: IA_FILLED_CUTOUT_PATH,
            fill: 'white',
            'fill-rule': 'evenodd',
            'clip-rule': 'evenodd'
        }));
    } else {
        svg.appendChild?.(createSvgNode(doc, 'path', {
            d: IA_OUTLINE_BOX_PATH,
            fill: 'none',
            stroke: 'white',
            'stroke-width': '1.8'
        }));
        svg.appendChild?.(createSvgNode(doc, 'path', {
            d: IA_GLYPHS_PATH,
            fill: 'white',
            'fill-rule': 'evenodd',
            'clip-rule': 'evenodd'
        }));
    }
}

function syncIaTooltipLabel(doc) {
    const tip = doc?.getElementById?.(IA_TOOLTIP_ID);
    if (!tip) return;
    const label = 'Subtítulos IA';
    const labelEl = tip.querySelector?.('.supratube-ia-tooltip-label') || tip.children?.[0];
    if (labelEl && labelEl.textContent !== label) {
        labelEl.textContent = label;
    }
}

function ensureIaTooltip(player, doc) {
    if (!player || !doc?.createElement) return null;
    let tip = player.querySelector?.(`#${IA_TOOLTIP_ID}`) || doc.getElementById?.(IA_TOOLTIP_ID) || null;
    if (!tip) {
        tip = doc.createElement('div');
        tip.id = IA_TOOLTIP_ID;
        tip.className = 'supratube-ia-tooltip';
        tip.setAttribute?.('data-visible', '0');
        tip.setAttribute?.('role', 'tooltip');
        if (tip.style) tip.style.display = 'none';
        const labelSpan = doc.createElement('span');
        labelSpan.className = 'supratube-ia-tooltip-label';
        labelSpan.textContent = 'Subtítulos IA';
        const keySpan = doc.createElement('span');
        keySpan.className = 'supratube-ia-tooltip-key';
        keySpan.textContent = IA_SHORTCUT_KEY.toUpperCase();
        tip.appendChild?.(labelSpan);
        tip.appendChild?.(keySpan);
        player.appendChild?.(tip);
    } else if (tip.parentElement && tip.parentElement !== player) {
        player.appendChild?.(tip);
    }
    return tip;
}

function isEditableShortcutTarget(el) {
    let cur = el;
    for (let depth = 0; cur && depth < 5; depth++) {
        const tag = String(cur.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (cur.isContentEditable || cur.getAttribute?.('contenteditable') === 'true') return true;
        if (typeof cur.closest === 'function' && cur.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) {
            return true;
        }
        cur = cur.parentElement || null;
    }
    return false;
}

function ensureIaKeyboardShortcut(doc, win) {
    if (!win || typeof win.addEventListener !== 'function' || win.__supratubeIaKeyBound) return;
    win.__supratubeIaKeyBound = true;
    win.addEventListener('keydown', ev => {
        if (!ev || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || ev.repeat) return;
        if (String(ev.key || '').toLowerCase() !== IA_SHORTCUT_KEY) return;
        const pathTarget = typeof ev.composedPath === 'function' ? ev.composedPath()[0] : null;
        if (isEditableShortcutTarget(pathTarget || ev.target) || isEditableShortcutTarget(doc?.activeElement)) return;
        const curCtrl = getFallbackCtrl(win);
        if (typeof curCtrl.onIaToggle !== 'function') return;
        const hasSurface = Boolean(
            doc?.getElementById?.(IA_CC_BTN_ID) ||
            curCtrl.activeVid ||
            curCtrl.bgPreVid ||
            isShortsUrl(win?.location?.pathname || '') ||
            /^\/watch\b/.test(win?.location?.pathname || '')
        );
        if (!hasSurface) return;
        ev.preventDefault?.();
        ev.stopPropagation?.();
        curCtrl.onIaToggle(win, doc);
    }, true);
}

function applyIaButtonState(btn, doc, active) {
    if (!btn) return;
    const label = 'Subtítulos IA';
    const tooltip = `${label} (${IA_SHORTCUT_KEY})`;
    btn.setAttribute?.('data-active', active ? '1' : '0');
    btn.setAttribute?.('aria-pressed', active ? 'true' : 'false');
    btn.setAttribute?.('aria-label', tooltip);
    btn.removeAttribute?.('title');
    btn.setAttribute?.('data-tooltip-title', tooltip);
    btn.setAttribute?.('data-title-no-tooltip', label);
    btn.setAttribute?.('aria-keyshortcuts', IA_SHORTCUT_KEY);
    renderIaButtonIcon(btn, doc, active);
    syncIaTooltipLabel(doc);
}

/** Sync active state of all injected SupraTube IA caption buttons with current Whisper session. */
function syncAiSubtitleButtonState(
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null
) {
    if (!doc) return;
    const ctrl = getFallbackCtrl(win);
    const active = Boolean(
        (ctrl.whisperVid && ctrl.activeVid === ctrl.whisperVid) ||
        (ctrl.manualOverlayActive && ctrl.activeVid)
    );
    const nodes = [];
    if (typeof doc.querySelectorAll === 'function') {
        try {
            const list = doc.querySelectorAll(`.${IA_CC_BTN_ID}, #${IA_CC_BTN_ID}`);
            if (list) nodes.push(...list);
        } catch {}
    }
    if (!nodes.length && typeof doc.getElementById === 'function') {
        const single = doc.getElementById(IA_CC_BTN_ID);
        if (single) nodes.push(single);
    }
    for (const btn of nodes) {
        applyIaButtonState(btn, doc, active);
    }
}

/** Remove all SupraTube IA caption buttons and hover tooltip pills (on teardown or disabling feature). */
function removeAiSubtitleButtons(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return;
    if (typeof doc.getElementById === 'function') {
        try { doc.getElementById(IA_TOOLTIP_ID)?.remove?.(); } catch {}
    }
    if (!doc.querySelectorAll) return;
    try {
        for (const el of Array.from(doc.querySelectorAll(`.${IA_CC_BTN_ID}, #${IA_CC_BTN_ID}, #${IA_TOOLTIP_ID}`))) {
            el.remove?.();
        }
    } catch {}
}

/** Mount the IA subtitles button beside the native YouTube CC button on Watch controls. */
function ensureAiSubtitleButton({
    player,
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    enabled = true,
    onToggle = null
} = {}) {
    if (!doc || !win) return null;
    const ctrl = getFallbackCtrl(win);
    if (!enabled) {
        ctrl.onIaToggle = null;
        removeAiSubtitleButtons(doc);
        return null;
    }
    if (typeof onToggle === 'function') ctrl.onIaToggle = onToggle;
    ensureIaKeyboardShortcut(doc, win);

    if (!player || player.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || '')) {
        removeAiSubtitleButtons(doc);
        return null;
    }

    const ccBtn = findFallbackCcButton(player, doc);
    const parent = ccBtn?.parentElement;
    if (!ccBtn || !parent) return null;
    if (typeof ccBtn.closest === 'function' && !ccBtn.closest('.ytp-right-controls')) return null;

    ensureIaButtonStyle(doc);
    ensureIaTooltip(player, doc);

    let btn = parent.querySelector?.(`#${IA_CC_BTN_ID}`) || doc.getElementById?.(IA_CC_BTN_ID) || null;
    if (!btn) {
        btn = doc.createElement('button');
        btn.id = IA_CC_BTN_ID;
        btn.type = 'button';
        btn.className = `ytp-button ${IA_CC_BTN_ID}`;
        btn.setAttribute?.('data-priority', '5');
        btn.addEventListener?.('click', ev => {
            ev?.preventDefault?.();
            ev?.stopPropagation?.();
            const curCtrl = getFallbackCtrl(win);
            if (ev?.isTrusted) {
                const nowTs = Date.now();
                if (curCtrl.lastIaDomClickTs && nowTs - curCtrl.lastIaDomClickTs < 400) return;
                curCtrl.lastIaDomClickTs = nowTs;
            }
            curCtrl.onIaToggle?.(win, doc);
        });
    }

    if (!btn.__supratubeTooltipBound) {
        btn.__supratubeTooltipBound = true;
        const showTip = () => {
            const tip = ensureIaTooltip(player, doc);
            if (!tip) return;
            syncIaTooltipLabel(doc, btn.getAttribute?.('data-active') === '1');
            tip.setAttribute?.('data-visible', '1');
            if (tip.style) {
                tip.style.display = 'inline-flex';
                const pRect = player.getBoundingClientRect?.();
                const bRect = btn.getBoundingClientRect?.();
                if (pRect && bRect && pRect.width > 0 && bRect.width > 0) {
                    const tw = Number(tip.offsetWidth) || Number(tip.getBoundingClientRect?.()?.width) || 128;
                    const centerLeft = (bRect.left - pRect.left) + (bRect.width / 2) - (tw / 2);
                    const clampedLeft = Math.max(8, Math.min(pRect.width - tw - 8, Math.round(centerLeft)));
                    const bottomPx = Math.round(Math.max(52, (pRect.bottom - bRect.top) + 10));
                    tip.style.left = `${clampedLeft}px`;
                    tip.style.right = 'auto';
                    tip.style.top = 'auto';
                    tip.style.bottom = `${bottomPx}px`;
                } else {
                    tip.style.left = 'auto';
                    tip.style.right = '96px';
                    tip.style.top = 'auto';
                    tip.style.bottom = '58px';
                }
            }
            const ytTip = player.querySelector?.('.ytp-tooltip') || doc.querySelector?.('.ytp-tooltip');
            if (ytTip?.style) ytTip.style.opacity = '0';
        };
        const hideTip = () => {
            const tip = doc.getElementById?.(IA_TOOLTIP_ID);
            if (tip) {
                tip.setAttribute?.('data-visible', '0');
                if (tip.style) tip.style.display = 'none';
            }
            const ytTip = player.querySelector?.('.ytp-tooltip') || doc.querySelector?.('.ytp-tooltip');
            if (ytTip?.style) ytTip.style.opacity = '';
        };
        for (const evName of ['pointerenter', 'mouseenter', 'focus']) {
            btn.addEventListener?.(evName, showTip);
        }
        for (const evName of ['pointerleave', 'mouseleave', 'blur', 'click']) {
            btn.addEventListener?.(evName, hideTip);
        }
    }

    if (btn.parentElement !== parent || ccBtn.nextSibling !== btn) {
        parent.insertBefore?.(btn, ccBtn.nextSibling || null);
    }

    const active = Boolean(
        (ctrl.whisperVid && ctrl.activeVid === ctrl.whisperVid) ||
        (ctrl.manualOverlayActive && ctrl.activeVid)
    );
    applyIaButtonState(btn, doc, active);
    return btn;
}

/** Toggle live Whisper AI captions manually on the active video, even if the video has no tracks or matches user language. */
function startManualAiCaptions({
    player,
    videoId,
    userLang = 'es',
    asrEngine = '',
    aiAudioLang = '',
    aiTranslate = undefined,
    aiTranslateLang = '',
    changeNotice = '',
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    requestFn = gmRequest
} = {}) {
    if (!player || !videoId || !doc || !win) return false;
    const ctrl = getFallbackCtrl(win);
    if (
        (ctrl.whisperVid === videoId && ctrl.activeVid === videoId && ctrl.whisperManualForce) ||
        (ctrl.manualOverlayActive && ctrl.activeVid === videoId)
    ) {
        clearFallbackCaptions(doc, win);
        return false;
    }

    const video = resolveActiveVideoElement(player, doc);
    if (!video) return false;

    const transPrefs = resolveAiTranslatePrefs(doc, { aiTranslate, aiTranslateLang, userLang });
    const baseUser = transPrefs.targetLang;
    const engine = resolveAsrEngineChoice(asrEngine || readPreferredAsrEngine(doc, userLang), userLang);
    const audioLang = (aiAudioLang || readPreferredAiAudioLang(doc) || 'auto');
    ctrl.sameLangVideos.delete(videoId);
    ctrl.manualForcePendingVid = videoId;
    ctrl.activePlayer = player;
    clearTimeout(ctrl.watchdogTimer);
    ctrl.watchdogTimer = null;
    getTtState(win).onFailureCallbacks.delete(videoId);
    ensureIaButtonStyle(doc);
    ensureShortsCaptionStyle(doc);
    player.setAttribute?.('data-supratube-ai-subs-active', '1');
    doc.documentElement?.setAttribute?.('data-supratube-ai-subs-active', '1');
    const ccBtn = findFallbackCcButton(player, doc);
    const nativeSubsOn =
        (typeof player.isSubtitlesOn === 'function' && player.isSubtitlesOn()) ||
        ccBtn?.getAttribute?.('aria-pressed') === 'true';
    if (nativeSubsOn && typeof player.toggleSubtitles === 'function') {
        try { player.toggleSubtitles(); } catch {}
    }
    try { player.setOption?.('captions', 'track', {}); } catch {}
    try { player.unloadModule?.('captions'); } catch {}
    deactivateNativeCcButtonVisual(player, doc, win);

    const initialMsg = video?.paused ? 'Subtítulos IA listos (reproduce el video)' : 'Haz clic en ⚙ para acceder a la configuración.';
    const tap = win.__supratubeAudioTap;
    const hasBridge = doc?.documentElement?.dataset?.supratubeWhisperBridge === '1';
    const canTorrent = Boolean(
        typeof win?.fetch === 'function' &&
        (typeof win?.AudioContext === 'function' || typeof win?.webkitAudioContext === 'function' || typeof win?.OfflineAudioContext === 'function')
    );
    const hasTap = Boolean(tap?.installed && typeof tap.getSegments === 'function');
    const srtKey = `${videoId}:${transPrefs.cacheTag}:${engine}:${audioLang}`;
    if (typeof ctrl.stopBgPretranscribe === 'function') {
        try { ctrl.stopBgPretranscribe({ keepWhisper: true }); } catch {}
    }
    try { win.__supratubeManualAiActive = true; } catch {}
    const ok = (hasBridge && (hasTap || canTorrent))
        ? startAiPretranscribeFallback({
            player,
            video,
            videoId,
            userLang: baseUser,
            nativeLang: userLang,
            asrEngine: engine,
            aiAudioLang: audioLang,
            srtKey,
            manualForce: true,
            changeNotice,
            doc,
            win,
            requestFn
        })
        : startWhisperLiveFallback({
            player,
            video,
            videoId,
            userLang: baseUser,
            nativeLang: userLang,
            asrEngine: engine,
            aiAudioLang: audioLang,
            doc,
            win,
            requestFn,
            manualForce: true,
            changeNotice,
            initialMessage: changeNotice || initialMsg
        });
    if (!ok) {
        try { win.__supratubeManualAiActive = false; } catch {}
        player.removeAttribute?.('data-supratube-ai-subs-active');
        doc.documentElement?.removeAttribute?.('data-supratube-ai-subs-active');
        ctrl.activePlayer = null;
    }
    syncAiSubtitleButtonState(doc, win);
    return ok;
}

/** Silently warm the local AI model and pre-transcribe fragments before the user clicks [IA]. */
function startBackgroundAiPretranscribe({
    player,
    videoId,
    userLang = 'es',
    asrEngine = '',
    aiAudioLang = '',
    aiTranslate = undefined,
    aiTranslateLang = '',
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    requestFn = gmRequest
} = {}) {
    if (!player || !videoId || !doc || !win) return false;
    if (doc?.documentElement?.dataset?.supratubeWhisperBridge !== '1') return false;
    if (isFallbackCaptionsActive(win, videoId)) return false;

    const ctrl = getFallbackCtrl(win);
    if (ctrl.iaDownloadInFlightVid === videoId || ctrl.whisperVid === videoId) return false;

    const video = resolveActiveVideoElement(player, doc);
    if (!video) return false;

    const transPrefs = resolveAiTranslatePrefs(doc, { aiTranslate, aiTranslateLang, userLang });
    const baseUser = transPrefs.targetLang;
    const engine = resolveAsrEngineChoice(asrEngine || readPreferredAsrEngine(doc, userLang), userLang);
    const audioLang = (aiAudioLang || readPreferredAiAudioLang(doc) || 'auto');
    const srtKey = `${videoId}:${transPrefs.cacheTag}:${engine}:${audioLang}`;
    if (ctrl.bgPreVid === videoId && ctrl.bgPreKey === srtKey) return true;

    const tap = win.__supratubeAudioTap;
    const hasTap = Boolean(tap?.installed && typeof tap.getSegments === 'function');
    const canTorrent = Boolean(
        (typeof win?.fetch === 'function' || typeof GM_xmlhttpRequest === 'function' || requestFn !== gmRequest) &&
        (typeof win?.AudioContext === 'function' || typeof win?.webkitAudioContext === 'function' || typeof win?.OfflineAudioContext === 'function')
    );
    if (!hasTap && !canTorrent) return false;

    return startAiPretranscribeFallback({
        player,
        video,
        videoId,
        userLang: baseUser,
        nativeLang: userLang,
        asrEngine: engine,
        aiAudioLang: audioLang,
        srtKey,
        manualForce: true,
        silentBackground: true,
        doc,
        win,
        requestFn
    });
}

/** Stop silent background pre-transcription without disturbing any active subtitle UI. */
function stopBackgroundAiPretranscribe(win = typeof window !== 'undefined' ? window : null, opts = {}) {
    const ctrl = getFallbackCtrl(win);
    if (typeof ctrl.stopBgPretranscribe === 'function') {
        try { ctrl.stopBgPretranscribe(opts); } catch {}
        ctrl.stopBgPretranscribe = null;
    }
    if (!opts?.keepWhisper) {
        ctrl.bgPreVid = null;
        ctrl.bgPreKey = null;
    }
}

/** Restart active AI live subtitles when the user switches ASR motor or voice language in the popup menu. */
function restartActiveAiCaptionsIfRunning({
    player,
    videoId,
    userLang = 'es',
    asrEngine = '',
    aiAudioLang = '',
    aiTranslate = undefined,
    aiTranslateLang = '',
    changeNotice = '',
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    requestFn = gmRequest
} = {}) {
    if (!player || !videoId || !doc || !win) return false;
    const ctrl = getFallbackCtrl(win);
    const isRunning =
        (ctrl.whisperVid === videoId && ctrl.activeVid === videoId) ||
        (ctrl.manualOverlayActive && ctrl.activeVid === videoId);
    if (!isRunning) return false;
    const wasManual = Boolean(ctrl.whisperManualForce || ctrl.manualOverlayActive);
    const rawEng = String(asrEngine || '').trim().toLowerCase();
    const effEng = resolveAsrEngineChoice(asrEngine || readPreferredAsrEngine(doc, userLang), userLang);
    const defaultNotice = rawEng
        ? (rawEng === 'auto'
            ? `Motor IA cambiado a Automático (${formatAsrEngineLabel(effEng)})`
            : `Motor IA cambiado a ${formatAsrEngineLabel(effEng)}`)
        : 'Configuración de subtítulos IA actualizada.';
    const finalNotice = String(changeNotice || defaultNotice).trim();
    clearFallbackCaptions(doc, win, { keepWhisper: true });
    if (wasManual) {
        return startManualAiCaptions({
            player,
            videoId,
            userLang,
            asrEngine,
            aiAudioLang,
            aiTranslate,
            aiTranslateLang,
            changeNotice: finalNotice,
            doc,
            win,
            requestFn
        });
    }
    const video = resolveActiveVideoElement(player, doc);
    if (!video) return false;
    const transPrefs = resolveAiTranslatePrefs(doc, { aiTranslate, aiTranslateLang, userLang });
    return startWhisperLiveFallback({
        player,
        video,
        videoId,
        userLang: transPrefs.targetLang,
        nativeLang: userLang,
        asrEngine,
        aiAudioLang,
        doc,
        win,
        requestFn,
        manualForce: false,
        changeNotice: finalNotice,
        initialMessage: finalNotice
    });
}

const UNAVAILABLE_CC_TT_RE = /subt[ií]tulos no disponibles|captions unavailable|subtitles.*unavailable/i;

function syncCcHoverTooltip(doc, label) {
    if (!doc) return;
    const nodes = [];
    if (typeof doc.querySelectorAll === 'function') {
        try {
            const list = doc.querySelectorAll('.ytp-tooltip-text');
            if (list) nodes.push(...list);
        } catch {}
    }
    if (!nodes.length && typeof doc.querySelector === 'function') {
        try {
            const single = doc.querySelector('.ytp-tooltip-text');
            if (single) nodes.push(single);
        } catch {}
    }
    for (const tt of nodes) {
        if (!tt || !UNAVAILABLE_CC_TT_RE.test(String(tt.textContent || ''))) continue;
        const childNodes = tt.childNodes ? Array.from(tt.childNodes) : [];
        const hasElementChild = childNodes.some((n) => n && n.nodeType === 1);
        if (hasElementChild) {
            let replaced = false;
            for (const child of childNodes) {
                if (child?.nodeType === 3 && UNAVAILABLE_CC_TT_RE.test(String(child.textContent || ''))) {
                    child.textContent = `${label} `;
                    replaced = true;
                    break;
                }
            }
            if (replaced) continue;
        }
        tt.textContent = label;
    }
}

function findFallbackCcButton(player, doc) {
    return player?.querySelector?.('.ytp-subtitles-button') || doc?.querySelector?.('.ytp-subtitles-button') || null;
}

function applyCcActiveAttrs(ui, doc) {
    if (!ui?.active || !ui.ccBtn || ui.suppressObs) return;
    const { ccBtn } = ui;
    ui.suppressObs = true;
    try {
        const label = ui.mode === 'whisper' ? 'Subtítulos IA' : 'Subtítulos';
        const tooltip = `${label} (c)`;
        const setIfDiff = (el, k, v) => {
            if (el?.getAttribute?.(k) !== v) el?.setAttribute?.(k, v);
        };
        setIfDiff(ccBtn, 'data-supratube-cc-active', '1');
        setIfDiff(ccBtn, 'aria-pressed', 'true');
        setIfDiff(ccBtn, 'aria-label', tooltip);
        setIfDiff(ccBtn, 'data-tooltip-title', tooltip);
        setIfDiff(ccBtn, 'data-title-no-tooltip', label);
        if (ccBtn.hasAttribute?.('aria-disabled') || ccBtn.getAttribute?.('aria-disabled') !== null) {
            ccBtn.removeAttribute?.('aria-disabled');
        }
        if (ccBtn.disabled) ccBtn.disabled = false;
        if (ccBtn.hasAttribute?.('disabled')) ccBtn.removeAttribute?.('disabled');
        if (ccBtn.style?.display === 'none') ccBtn.style.display = '';

        const iconWrap = ccBtn.querySelector?.('.ytp-subtitles-button-icon');
        if (iconWrap) {
            if (ui.origIconFillOpacity === undefined) {
                ui.origIconFillOpacity = iconWrap.getAttribute?.('fill-opacity') ?? null;
            }
            setIfDiff(iconWrap, 'fill-opacity', '1');
        }

        const svg = ccBtn.querySelector?.('svg');
        if (svg) {
            if (ui.origSvgFillOpacity === undefined) {
                ui.origSvgFillOpacity = svg.getAttribute?.('fill-opacity') ?? null;
            }
            if (svg.hasAttribute?.('fill-opacity') || svg.getAttribute?.('fill-opacity') !== null) {
                svg.removeAttribute?.('fill-opacity');
            }
        }

        const path = ccBtn.querySelector?.('svg path');
        if (path) {
            if (ui.origPathFillOpacity === undefined) {
                ui.origPathFillOpacity = path.getAttribute?.('fill-opacity') ?? null;
            }
            if (path.hasAttribute?.('fill-opacity') || path.getAttribute?.('fill-opacity') !== null) {
                path.removeAttribute?.('fill-opacity');
            }
            if (svg?.getAttribute?.('viewBox') === '0 0 24 24') {
                if (ui.origPathD === null) ui.origPathD = path.getAttribute?.('d') ?? null;
                if (path.getAttribute?.('d') !== FILLED_CC_SVG_PATH) {
                    path.setAttribute?.('d', FILLED_CC_SVG_PATH);
                }
            }
        }
        syncCcHoverTooltip(doc, label);
    } finally {
        ui.suppressObs = false;
    }
}

function restoreCcAttr(el, attr, prev) {
    if (!el) return;
    if (prev === null || prev === undefined) el.removeAttribute?.(attr);
    else el.setAttribute?.(attr, prev);
}

function clearUiTooltipTimers(ui) {
    if (!ui?.tooltipTimers?.length) return;
    for (const id of ui.tooltipTimers) clearTimeout(id);
    ui.tooltipTimers.length = 0;
}

function restoreFallbackCcButton(win) {
    const ctrl = getFallbackCtrl(win);
    const ui = ctrl.ccUi;
    if (!ui) return;
    ctrl.ccUi = null;
    ui.active = false;
    ui.suppressObs = true;
    try {
        try { ui.observer?.disconnect?.(); } catch {}
        clearUiTooltipTimers(ui);
        const { ccBtn } = ui;
        if (!ccBtn) return;
        if (ui.onHover) {
            for (const ev of ['pointerenter', 'mouseenter', 'focus']) {
                ccBtn.removeEventListener?.(ev, ui.onHover, true);
            }
        }
        ccBtn.removeAttribute?.('data-supratube-cc-active');
        for (const attr of CC_TRACKED_ATTRS) {
            restoreCcAttr(ccBtn, attr, ui.origAttrs[attr]);
        }
        ccBtn.disabled = Boolean(ui.origDisabled);
        if (ui.origDisabled) ccBtn.setAttribute?.('disabled', '');
        if (ccBtn.style) ccBtn.style.display = ui.origDisplay;
        if (ui.origIconFillOpacity !== undefined) {
            restoreCcAttr(ccBtn.querySelector?.('.ytp-subtitles-button-icon'), 'fill-opacity', ui.origIconFillOpacity);
        }
        if (ui.origSvgFillOpacity !== undefined) {
            restoreCcAttr(ccBtn.querySelector?.('svg'), 'fill-opacity', ui.origSvgFillOpacity);
        }
        const path = ccBtn.querySelector?.('svg path');
        if (path) {
            if (ui.origPathFillOpacity !== undefined) {
                restoreCcAttr(path, 'fill-opacity', ui.origPathFillOpacity);
            }
            if (ui.origPathD !== null) {
                path.setAttribute?.('d', ui.origPathD);
            }
        }
    } finally {
        ui.suppressObs = false;
    }
}

const HOLLOW_CC_SVG_PATH =
    'M19 4H5c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H5V6h14v12zM7 11h2v2H7v-2zm4 0h6v2h-6v-2zm0 4h2v2h-2v-2zm-4 0h2v2H7v-2zm8 0h2v2h-2v-2z';

function hasDedicatedIaButton(doc, ctrl) {
    return Boolean(
        ctrl?.whisperManualForce ||
        ctrl?.manualOverlayActive ||
        doc?.getElementById?.(IA_CC_BTN_ID) ||
        doc?.documentElement?.getAttribute?.('data-supratube-ai-subs-active') === '1'
    );
}

function deactivateNativeCcButtonVisual(player, doc, win) {
    restoreFallbackCcButton(win);
    const ccBtn = findFallbackCcButton(player, doc);
    if (!ccBtn) return;
    ccBtn.removeAttribute?.('data-supratube-cc-active');
    if (ccBtn.getAttribute?.('aria-pressed') === 'true') {
        ccBtn.setAttribute?.('aria-pressed', 'false');
    }
    const path = ccBtn.querySelector?.('svg path');
    if (path && path.getAttribute?.('d') === FILLED_CC_SVG_PATH) {
        path.setAttribute?.('d', HOLLOW_CC_SVG_PATH);
    }
}

function syncWhisperCcButtonVisual(player, doc, win, ctrl, forceReattach = false) {
    if (hasDedicatedIaButton(doc, ctrl)) {
        deactivateNativeCcButtonVisual(player, doc, win);
    } else if (forceReattach || !ctrl.ccUi || ctrl.ccUi.ccBtn?.isConnected === false) {
        setFallbackCcActive(player, doc, win, 'whisper');
    }
}

function setFallbackCcActive(player, doc, win, mode = 'layer1') {
    const ccBtn = findFallbackCcButton(player, doc);
    if (!ccBtn) return;
    const ctrl = getFallbackCtrl(win);
    if (ctrl.ccUi && ctrl.ccUi.ccBtn !== ccBtn) {
        restoreFallbackCcButton(win);
    }
    if (!ctrl.ccUi) {
        const nativelyActive =
            ccBtn.getAttribute?.('aria-pressed') === 'true' &&
            !ccBtn.disabled &&
            ccBtn.getAttribute?.('aria-disabled') !== 'true' &&
            ccBtn.style?.display !== 'none' &&
            !/no disponibles|unavailable/i.test(
                `${ccBtn.getAttribute?.('aria-label') || ''} ${ccBtn.getAttribute?.('data-tooltip-title') || ''}`
            );
        if (nativelyActive) return;

        ensureCcActiveStyle(doc);
        const origAttrs = {};
        for (const attr of CC_TRACKED_ATTRS) {
            origAttrs[attr] = ccBtn.getAttribute?.(attr) ?? null;
        }
        const svg = ccBtn.querySelector?.('svg');
        const path = ccBtn.querySelector?.('svg path');
        const ui = {
            ccBtn,
            origAttrs,
            origDisabled: Boolean(ccBtn.disabled),
            origDisplay: ccBtn.style?.display ?? '',
            origPathD: (svg?.getAttribute?.('viewBox') === '0 0 24 24' && path) ? (path.getAttribute?.('d') ?? null) : null,
            origIconFillOpacity: undefined,
            origSvgFillOpacity: undefined,
            origPathFillOpacity: undefined,
            tooltipTimers: [],
            onHover: null,
            observer: null,
            suppressObs: false,
            active: true,
            mode
        };
        ui.onHover = () => {
            if (!ui.active) return;
            applyCcActiveAttrs(ui, doc);
            clearUiTooltipTimers(ui);
            const label = ui.mode === 'whisper' ? 'Subtítulos IA' : 'Subtítulos';
            for (const delay of [0, 60, 160]) {
                ui.tooltipTimers.push(setTimeout(() => {
                    if (ui.active) syncCcHoverTooltip(doc, label);
                }, delay));
            }
        };
        for (const ev of ['pointerenter', 'mouseenter', 'focus']) {
            ccBtn.addEventListener?.(ev, ui.onHover, true);
        }
        if (typeof win?.MutationObserver === 'function') {
            try {
                ui.observer = new win.MutationObserver(() => {
                    if (ui.active && !ui.suppressObs) applyCcActiveAttrs(ui, doc);
                });
                ui.observer.observe(ccBtn, {
                    attributes: true,
                    attributeFilter: [...CC_TRACKED_ATTRS, 'disabled', 'style', 'fill-opacity', 'd'],
                    childList: true,
                    subtree: true
                });
            } catch {}
        }
        ctrl.ccUi = ui;
    } else {
        ctrl.ccUi.mode = mode;
        ctrl.ccUi.active = true;
    }
    applyCcActiveAttrs(ctrl.ccUi, doc);
}

/** Hide and remove the fallback caption overlay and tear down its sync loop or Whisper session. */
function clearFallbackCaptions(
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    { keepWhisper = false } = {}
) {
    const ctrl = getFallbackCtrl(win);
    clearTimeout(ctrl.watchdogTimer);
    ctrl.watchdogTimer = null;
    ctrl.activeVid = null;
    ctrl.inflightVid = null;
    ctrl.manualForcePendingVid = null;
    ctrl.manualOverlayActive = false;
    ctrl.hasReceivedWhisperCaption = false;
    ctrl.lastWhisperPct = 0;
    ctrl.showWhisperLine = null;
    ctrl.forceOverlay = false;
    restoreFallbackCcButton(win);
    if (typeof ctrl.stopWhisper === 'function') {
        try { ctrl.stopWhisper({ keepWhisper }); } catch {}
        ctrl.stopWhisper = null;
    }
    if (typeof ctrl.stopInPageStt === 'function') {
        try { ctrl.stopInPageStt(); } catch {}
        ctrl.stopInPageStt = null;
    }
    if (typeof ctrl.stopPretranscribe === 'function') {
        try { ctrl.stopPretranscribe({ keepWhisper }); } catch {}
        ctrl.stopPretranscribe = null;
    }
    ctrl.tickFallbackLoop = null;
    ctrl.whisperVid = null;
    ctrl.whisperManualForce = false;
    if (typeof ctrl.stopLoop === 'function') {
        try { ctrl.stopLoop(); } catch {}
        ctrl.stopLoop = null;
    }
    try { ctrl.activePlayer?.removeAttribute?.('data-supratube-ai-subs-active'); } catch {}
    ctrl.activePlayer = null;
    doc?.documentElement?.removeAttribute?.('data-supratube-ai-subs-active');
    doc?.getElementById?.('movie_player')?.removeAttribute?.('data-supratube-ai-subs-active');
    doc?.getElementById?.('shorts-player')?.removeAttribute?.('data-supratube-ai-subs-active');
    try {
        const flagged = doc?.querySelectorAll?.('[data-supratube-ai-subs-active]') || [];
        for (let i = 0; i < flagged.length; i++) {
            flagged[i]?.removeAttribute?.('data-supratube-ai-subs-active');
        }
    } catch {}
    clearTimeout(ctrl.cornerTimer);
    ctrl.cornerTimer = null;
    const cornerBox = doc?.getElementById?.(CORNER_BOX_ID);
    if (cornerBox) {
        try { cornerBox.remove(); } catch {}
    }
    const existing = doc?.getElementById?.(FALLBACK_BOX_ID);
    if (existing) {
        try { existing.remove(); } catch {}
    }
    const tip = doc?.getElementById?.(IA_TOOLTIP_ID);
    if (tip) {
        tip.setAttribute?.('data-visible', '0');
        if (tip.style) tip.style.display = 'none';
    }
    if (!keepWhisper) {
        try { if (win) win.__supratubeManualAiActive = false; } catch {}
        syncAiSubtitleButtonState(doc, win);
    }
}

const ROLLUP_TIMELINE_CACHE = new WeakMap();

const CJK_GLYPH_RE = /[\u3040-\u30ff\u3400-\u9fff]/u;
const CJK_BOUND_RE = /[\u3040-\u30ff\u3400-\u9fff。！？、，；：]/u;
const CJK_SPLIT_PUNCT_RE = /[。！？、，；：]/u;

function visualLineLength(str = '') {
    let w = 0;
    for (const ch of String(str || '')) w += CJK_GLYPH_RE.test(ch) ? 2 : 1;
    return w;
}

function splitCjkWords(text = '') {
    const raw = String(text || '').trim().split(/\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < raw.length; i++) {
        const tok = raw[i];
        if (!CJK_GLYPH_RE.test(tok) || tok.length <= 3) {
            out.push(tok);
            continue;
        }
        const chars = Array.from(tok);
        let buf = '';
        let cnt = 0;
        for (let k = 0; k < chars.length; k++) {
            const ch = chars[k];
            buf += ch;
            if (CJK_GLYPH_RE.test(ch)) cnt++;
            const isLast = k === chars.length - 1;
            const nextIsPunct = !isLast && /[。！？、，；：,.!?]/.test(chars[k + 1]);
            if (isLast || (/[。！？、，；：,.!?]/.test(ch) && buf.trim()) || (cnt >= 2 && !nextIsPunct)) {
                out.push(buf);
                buf = '';
                cnt = 0;
            }
        }
        if (buf) out.push(buf);
    }
    return out;
}

function joinRollupUnits(units = []) {
    let out = '';
    for (let i = 0; i < units.length; i++) {
        const u = String(units[i] || '').trim();
        if (!u) continue;
        if (!out) {
            out = u;
            continue;
        }
        const prevCh = Array.from(out).pop() || '';
        const nextCh = Array.from(u)[0] || '';
        if (CJK_BOUND_RE.test(prevCh) && CJK_BOUND_RE.test(nextCh)) {
            out += u;
        } else {
            out += ' ' + u;
        }
    }
    return out;
}

/** Greedily wrap text into YouTube rollup rows of at most maxLineChars characters. */
function wrapIntoRollupLines(text = '', maxLineChars = 40) {
    const raw = String(text ?? '').trim();
    if (!raw) return [];
    const limit = Math.max(18, Number(maxLineChars) || 40);
    if (raw.includes('\n')) {
        const explicit = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (explicit.length && explicit.every(l => visualLineLength(l) <= limit)) return explicit;
    }
    const clean = raw.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const words = clean.split(' ');
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const candidate = cur ? `${cur} ${w}` : w;
        if (visualLineLength(candidate) <= limit) {
            cur = candidate;
            continue;
        }
        if (CJK_GLYPH_RE.test(w) && visualLineLength(w) > limit) {
            const chars = Array.from(cur ? `${cur} ${w}` : w);
            cur = '';
            let lastPunctIdx = -1;
            let row = '';
            for (let k = 0; k < chars.length; k++) {
                const ch = chars[k];
                if (visualLineLength(row + ch) > limit && row) {
                    if (lastPunctIdx >= Math.floor(row.length * 0.45)) {
                        const splitAt = lastPunctIdx + 1;
                        lines.push(row.slice(0, splitAt).trim());
                        row = (row.slice(splitAt) + ch).trimStart();
                    } else {
                        lines.push(row.trim());
                        row = ch.trimStart();
                    }
                    lastPunctIdx = -1;
                } else {
                    row += ch;
                }
                if (CJK_SPLIT_PUNCT_RE.test(ch)) lastPunctIdx = row.length - 1;
            }
            cur = row.trim();
            continue;
        }
        if (cur) lines.push(cur);
        cur = w;
    }
    if (cur) lines.push(cur);
    return lines;
}

/** Resolve the native-style 2-row left-aligned upward roll-up display for timestamp timeSec using exact acoustic word timings. */
function resolveRollupCueDisplay(cues = [], timeSec = 0, { maxLineChars = 40, progressive = true, leadSec = 0 } = {}) {
    if (!Array.isArray(cues) || !cues.length) return { text: '', rollKey: '' };
    const limit = Math.max(18, Number(maxLineChars) || 40);
    let cached = ROLLUP_TIMELINE_CACHE.get(cues);
    if (!cached || cached.maxLineChars !== limit || cached.len !== cues.length) {
        const buildWeightedStarts = (words, start, end) => {
            const dur = Math.max(0.1, end - start);
            const revealDur = Math.max(0.16, dur * 0.62);
            const weights = words.map(w => Math.max(2, String(w).replace(/[\p{P}\p{S}]/gu, '').length));
            const totalW = weights.reduce((a, b) => a + b, 0) || words.length;
            let acc = 0;
            return words.map((_, m) => {
                const ws = +(start + revealDur * (acc / totalW)).toFixed(3);
                acc += weights[m];
                return ws;
            });
        };

        const lines = [];
        for (let i = 0; i < cues.length; i++) {
            const c = cues[i];
            const txt = String(c?.text || '').trim();
            if (!txt) continue;
            const cStart = Math.max(0, Number(c.start) || 0);
            const cEnd = Math.max(cStart + 0.1, Number(c.end) || cStart + 1.5);
            const cWords = Array.isArray(c.words)
                ? c.words.filter(w => w && String(w.w || '').trim() && Number.isFinite(Number(w.s)))
                : [];

            if (cWords.length > 0) {
                const grouped = [];
                let curGrp = [];
                for (let k = 0; k < cWords.length; k++) {
                    const wt = String(cWords[k].w).trim();
                    const nextTxt = joinRollupUnits([...curGrp.map(x => String(x.w).trim()), wt]);
                    if (curGrp.length && visualLineLength(nextTxt) > limit) {
                        grouped.push(curGrp);
                        curGrp = [cWords[k]];
                    } else {
                        curGrp.push(cWords[k]);
                    }
                }
                if (curGrp.length) grouped.push(curGrp);

                for (let k = 0; k < grouped.length; k++) {
                    const grp = grouped[k];
                    const lStart = Math.max(cStart, Number(grp[0].s) || cStart);
                    const lastW = grp[grp.length - 1];
                    const lEnd = k === grouped.length - 1
                        ? Math.max(lStart + 0.1, cEnd, Number(lastW.e) || lStart + 0.1)
                        : Math.max(lStart + 0.08, Number(grouped[k + 1][0].s) || Number(lastW.e) || lStart + 0.1);
                    lines.push({
                        index: lines.length,
                        start: +lStart.toFixed(3),
                        end: +lEnd.toFixed(3),
                        text: joinRollupUnits(grp.map(w => String(w.w).trim())),
                        words: grp.map(w => String(w.w).trim()),
                        wordStarts: grp.map(w => +Math.max(lStart, Number(w.s) || lStart).toFixed(3)),
                        hasAcousticWords: true
                    });
                }
                continue;
            }

            const cDur = cEnd - cStart;
            const wrapped = wrapIntoRollupLines(txt, limit);
            if (!wrapped.length) continue;
            const totalWeight = wrapped.reduce((s, l) => s + Math.max(4, visualLineLength(l)), 0);
            let cursor = cStart;
            for (let k = 0; k < wrapped.length; k++) {
                const lTxt = wrapped[k];
                const lEnd = k === wrapped.length - 1
                    ? cEnd
                    : +(cursor + (cDur * Math.max(4, visualLineLength(lTxt))) / totalWeight).toFixed(3);
                const lWords = splitCjkWords(lTxt);
                const endVal = Math.max(cursor + 0.08, lEnd);
                lines.push({
                    index: lines.length,
                    start: cursor,
                    end: endVal,
                    text: lTxt,
                    words: lWords,
                    wordStarts: buildWeightedStarts(lWords, cursor, endVal),
                    hasAcousticWords: false
                });
                cursor = lEnd;
            }
        }
        lines.sort((a, b) => a.start - b.start || a.end - b.end);
        for (let m = 0; m < lines.length; m++) {
            lines[m].index = m;
            if (m < lines.length - 1) {
                const nxt = lines[m + 1];
                const nxtFirstWord = nxt.wordStarts?.length ? nxt.wordStarts[0] : nxt.start;
                const nextOnset = Math.max(0, Math.min(nxt.start, nxtFirstWord));
                if (nextOnset < nxt.start) nxt.start = +nextOnset.toFixed(3);
                if (nextOnset > lines[m].start + 0.04 && lines[m].end > nextOnset) {
                    lines[m].end = +nextOnset.toFixed(3);
                }
            }
        }
        cached = { maxLineChars: limit, len: cues.length, lines };
        ROLLUP_TIMELINE_CACHE.set(cues, cached);
    }

    const lines = cached.lines;
    if (!lines.length) return { text: '', rollKey: '' };
    const t = Math.max(0, (Number(timeSec) || 0) + (Number(leadSec) || 0));
    let lo = 0;
    let hi = lines.length - 1;
    let latestIdx = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lines[mid].start <= t) {
            latestIdx = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    if (latestIdx < 0) return { text: '', rollKey: '' };
    const activeIdx = t <= lines[latestIdx].end + 0.95 ? latestIdx : -1;
    if (activeIdx < 0) return { text: '', rollKey: '' };

    const cur = lines[activeIdx];
    const prev = activeIdx > 0 ? lines[activeIdx - 1] : null;
    const rollKey = `r:${cur.start.toFixed(2)}`;
    const hasTopPrev = Boolean(prev && (cur.start - prev.end <= 1.05));

    let activeText = cur.text;
    const dur = Math.max(0.1, cur.end - cur.start);
    if (progressive && cur.words.length > 1 && dur >= 0.28 && (hasTopPrev || cur.hasAcousticWords)) {
        let count = 1;
        for (let m = 1; m < cur.wordStarts.length; m++) {
            if (cur.wordStarts[m] <= t) count = m + 1;
            else break;
        }
        activeText = joinRollupUnits(cur.words.slice(0, Math.min(cur.words.length, count)));
    }
    if (!hasTopPrev) {
        return { text: activeText, rollKey };
    }
    return { text: `${prev.text}\n${activeText}`, rollKey };
}

function findActiveChunkText(chunks, timeSec) {
    if (!chunks.length) return '';
    let lo = 0;
    let hi = chunks.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const c = chunks[mid];
        if (timeSec < c.start) hi = mid - 1;
        else if (timeSec >= c.end) lo = mid + 1;
        else return c.text;
    }
    return '';
}

function computeCaptionMaxLineChars(player, isShorts, fontPx) {
    const cw = Number(player?.clientWidth) || (isShorts ? 380 : 900);
    if (isShorts) {
        const px = Math.max(14, Number(fontPx) || 17);
        return Math.max(18, Math.min(25, Math.floor((cw * 0.86) / (px * 0.62))));
    }
    const px = Math.max(16, Number(fontPx) || 22);
    return Math.max(28, Math.min(40, Math.floor((cw * 0.80) / (px * 0.58))));
}

function startFallbackSyncLoop({ player, video, videoId, doc, win, getChunks, onCaptionVisible = null }) {
    const ctrl = getFallbackCtrl(win);
    if (typeof ctrl.stopLoop === 'function') {
        try { ctrl.stopLoop(); } catch {}
    }
    ctrl.activeVid = videoId;
    if (ctrl.manualOverlayActive) {
        deactivateNativeCcButtonVisual(player, doc, win);
    } else {
        setFallbackCcActive(player, doc, win, 'layer1');
    }

    let lastRenderedTxt = null;
    let lastRenderedFont = 0;
    let lastRenderedRollKey = '';
    let cachedBox = null;
    let cachedMaxLineChars = 40;
    let cachedIsShorts = false;
    let lastHousekeepingMs = 0;
    let nativeHidden = false;
    const runHousekeeping = force => {
        const now = Date.now();
        if (!force && cachedBox && cachedBox.isConnected !== false && now - lastHousekeepingMs < 500) {
            return cachedBox;
        }
        lastHousekeepingMs = now;
        if (!isVideoStillActive(player, win, videoId)) {
            clearFallbackCaptions(doc, win);
            return null;
        }
        if (!ctrl.forceOverlay && typeof player.isSubtitlesOn === 'function' && player.isSubtitlesOn() === false) {
            clearFallbackCaptions(doc, win);
            return null;
        }
        if (ctrl.manualOverlayActive && !ctrl.whisperVid) {
            deactivateNativeCcButtonVisual(player, doc, win);
        } else if (hasDedicatedIaButton(doc, ctrl)) {
            deactivateNativeCcButtonVisual(player, doc, win);
        } else if (!ctrl.ccUi || ctrl.ccUi.ccBtn?.isConnected === false) {
            setFallbackCcActive(player, doc, win, 'layer1');
        }
        cachedBox = ensureFallbackBox(player, doc, win);
        if (!cachedBox) return null;
        cachedIsShorts = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
        const segForWidth = cachedBox.children?.[0];
        const fontForWidth = segForWidth?.__supratubeLineStyle?.fontPx || (cachedIsShorts ? 17 : 22);
        cachedMaxLineChars = computeCaptionMaxLineChars(player, cachedIsShorts, fontForWidth);
        nativeHidden = Boolean(!ctrl.whisperManualForce && hasVisibleNativeCaptions(player));
        if (nativeHidden) {
            cachedBox.style.display = 'none';
        }
        return cachedBox;
    };

    const renderTick = (forceHousekeeping = false) => {
        if (ctrl.activeVid !== videoId) return;
        const box = runHousekeeping(forceHousekeeping);
        if (!box || nativeHidden) return;
        const t = Number(video?.currentTime) || 0;
        const activeList = getChunks();
        const isShorts = cachedIsShorts;
        const segEl = box.children?.[0];
        const curFont = segEl?.__supratubeLineStyle?.fontPx || (isShorts ? 17 : 22);
        const maxLineChars = cachedMaxLineChars || (isShorts ? 22 : 40);
        const roll = resolveRollupCueDisplay(activeList, t, {
            maxLineChars,
            progressive: true,
            leadSec: video?.paused ? 0 : 0.16
        });
        const formatted = roll.text;
        const rollKey = roll.rollKey;
        if (formatted && typeof onCaptionVisible === 'function') {
            onCaptionVisible(formatted);
        }
        const needsDomRender = Boolean(segEl && (formatted !== lastRenderedTxt || rollKey !== lastRenderedRollKey || curFont !== lastRenderedFont || (formatted && !segEl.children?.length)));
        if (!needsDomRender) return;

        lastRenderedTxt = formatted;
        lastRenderedRollKey = rollKey;
        lastRenderedFont = curFont;
        renderOverlayCaptionLines(segEl, formatted, doc, { isShorts, align: 'center', rollKey });
        const nextDisplay = formatted ? 'block' : 'none';
        if (box.style.display !== nextDisplay) box.style.display = nextDisplay;
        if (formatted && box.getAttribute?.('data-supratube-custom-pos') === '1') {
            reclampFallbackBoxPosition(box, player, doc, win);
        }
    };

    ctrl.tickFallbackLoop = () => renderTick(true);
    const onTime = () => renderTick(false);
    const onSeeked = () => renderTick(true);
    video.addEventListener?.('timeupdate', onTime, { passive: true });
    video.addEventListener?.('seeked', onSeeked, { passive: true });
    const timer = typeof setInterval === 'function' ? setInterval(() => {
        if (ctrl.activeVid === videoId && !video.paused) renderTick(false);
    }, 50) : null;
    if (timer && typeof timer.unref === 'function') timer.unref();

    ctrl.stopLoop = () => {
        if (ctrl.tickFallbackLoop) ctrl.tickFallbackLoop = null;
        video.removeEventListener?.('timeupdate', onTime);
        video.removeEventListener?.('seeked', onSeeked);
        if (timer !== null) clearInterval(timer);
    };
    renderTick(true);
}

function buildChunksForSegments(segments, translatedByIdx, maxChars) {
    const chunks = [];
    for (let i = 0; i < segments.length; i++) {
        const text = translatedByIdx[i] ?? segments[i].text;
        chunks.push(...splitTranslatedTextIntoTimedChunks(segments[i].start, segments[i].end, text, maxChars));
    }
    return chunks;
}

function dispatchWhisperCmd(win, detail) {
    if (!win || typeof win.dispatchEvent !== 'function') return false;
    const Ev = typeof win.CustomEvent === 'function' ? win.CustomEvent : (typeof CustomEvent === 'function' ? CustomEvent : null);
    if (!Ev) return false;
    win.dispatchEvent(new Ev('supratube-whisper-cmd', { detail }));
    return true;
}

const INPAGE_HALLUC_RE = [
    /^(?:thank you|thanks|thanks for watching|thank you for watching|gracias|obrigado|merci)[\s.!]*$/i,
    /^(?:bye|goodbye|adios|adiós|see you|the end|subtitles by|transcribed by|subtítulos|music|música|applause|aplausos|laughter|risas|cheering|clapping)[\s.!]*$/i,
    /^(?:ah+|oh+|uh+|eh+|um+|hm+|mm+|mhm+|sh+|wow+|ooh+|aah+|ha{2,}|(?:ha){2,}|he{2,}|(?:he){2,}|ho+|(?:ho){2,}|(?:ja){2,}|(?:je){2,}|w+o+o+h*o*|(?:wo+)+|w+o+a+h+|w+h+o+a+|y+a+y+|y+e+a+h+|y+e+p+|y+u+p+|a+r+g+h+|u+g+h+|o+o+f+|o+u+c+h+|o+w+|e+w+|h+u+h+|n+a+h+|m+e+h+|p+s+s+t+|b+r+r+|g+r+r+|p+h+e+w+|w+h+e+w+|u+f+|u+y+|a+y+|b+u+a+h+|b+a+h+|p+u+f+|z+a+s+|b+o+o+m+|b+a+n+g+|p+o+w+)[\s.,!?\-…]*$/i,
    /^(?:(?:ah+|oh+|uh+|eh+|um+|hm+|mm+|mhm+|woo+|whoa+|woah+|ugh+|oof+|ow+|ha+|he+|ja+|je+)[\s.,!?\-…]+){1,6}$/i,
    /^\[[^\]]*\]$/,
    /^\([^)]*\)$/,
    /^\*[^*]*\*$/,
    /^♪.*♪$/,
    /^♪+$/
];
const INPAGE_STOPWORD_RE = /^(?:the|an?|el|la|los|las|lo|le|les|un|una|uno|unas|unos|de|del|al|en|con|por|para|and|or|but|so|if|of|to|in|on|at|it|is|as|be|by|we|you|your|he|she|me|my|they|this|that|um+|uh+|ah+|eh+|oh+|hm+|mm+|mhm+|sh+|music|song)$/i;

/** Filter non-speech Whisper artifacts from in-page fallback transcriptions. */
function cleanInPageWhisperText(raw) {
    const t = stNormalizePunctSpacing(raw);
    if (!t || !/[\p{L}\p{N}]/u.test(t)) return '';
    for (let i = 0; i < INPAGE_HALLUC_RE.length; i++) {
        if (INPAGE_HALLUC_RE[i].test(t)) return '';
    }
    const strippedPunct = t.replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '');
    if (strippedPunct.length <= 1 || INPAGE_STOPWORD_RE.test(strippedPunct)) return '';
    const words = t.split(' ');
    const norm = w => w.toLowerCase().replace(/[\p{P}\p{S}]/gu, '');
    let out = [];
    let i = 0;
    while (i < words.length) {
        const w = norm(words[i]);
        let reps = 1;
        while (i + reps < words.length && norm(words[i + reps]) === w) reps++;
        if (w && reps >= 3) {
            out.push(words[i]);
            i += reps;
        } else {
            out.push(words[i++]);
        }
    }
    const collapsed = out.join(' ').trim();
    return collapsed.length >= t.length * 0.4 ? collapsed : '';
}

/** Convert high-pass filtered, peak-normalized Float32Array samples into signed 16-bit PCM. */
function float32ToPcm16(f32) {
    const raw = f32 instanceof Float32Array ? f32 : new Float32Array(f32 || 0);
    const src = new Float32Array(raw.length);
    if (raw.length > 0) {
        let prevIn = raw[0];
        let prevOut = 0;
        for (let i = 0; i < raw.length; i++) {
            const x = raw[i];
            const y = x - prevIn + 0.96 * prevOut;
            prevIn = x;
            prevOut = y;
            src[i] = y;
        }
    }
    let maxAbs = 0;
    for (let i = 0; i < src.length; i++) {
        const a = Math.abs(src[i]);
        if (a > maxAbs) maxAbs = a;
    }
    const gain = (maxAbs >= 0.025 && maxAbs < 0.25) ? Math.min(2.2, 0.45 / maxAbs) : 1;
    const pcm16 = new Int16Array(src.length);
    for (let i = 0; i < src.length; i++) {
        let s = src[i] * gain;
        if (s < -1) s = -1;
        else if (s > 1) s = 1;
        pcm16[i] = s < 0 ? s * 32768 : s * 32767;
    }
    return pcm16;
}

/** Encode Int16Array PCM samples into base64 string. */
function pcm16ToBase64(pcm16) {
    const arr = pcm16 instanceof Int16Array ? pcm16 : new Int16Array(pcm16 || 0);
    const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    return encodeBase64Bytes(u8);
}

/** Wrap 16kHz mono PCM16 samples in a standard RIFF/WAVE header (harvested from Chan2TXT). */
function encodeWavFromPcm16(pcm16, sampleRate = 16000) {
    const arr = pcm16 instanceof Int16Array ? pcm16 : new Int16Array(pcm16 || 0);
    const dataLen = arr.byteLength;
    const wav = new Uint8Array(44 + dataLen);
    const dv = new DataView(wav.buffer);
    const writeAscii = (off, str) => {
        for (let i = 0; i < str.length; i++) wav[off + i] = str.charCodeAt(i);
    };
    writeAscii(0, 'RIFF');
    dv.setUint32(4, 36 + dataLen, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    writeAscii(36, 'data');
    dv.setUint32(40, dataLen, true);
    wav.set(new Uint8Array(arr.buffer, arr.byteOffset, dataLen), 44);
    return wav;
}

/** Build multipart/form-data payload around WAV bytes for public Whisper Gradio endpoints. */
function buildMultipartWav(wavBytes, fieldName = 'files', fileName = 'audio.wav') {
    const boundary = `----SupraTubeWav${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const enc = new TextEncoder();
    const head = enc.encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\nContent-Type: audio/wav\r\n\r\n`
    );
    const tail = enc.encode(`\r\n--${boundary}--\r\n`);
    const wav = wavBytes instanceof Uint8Array ? wavBytes : new Uint8Array(wavBytes || 0);
    const body = new Uint8Array(head.byteLength + wav.byteLength + tail.byteLength);
    body.set(head, 0);
    body.set(wav, head.byteLength);
    body.set(tail, head.byteLength + wav.byteLength);
    return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

/** Transcribe a 16kHz PCM16 slice through companion Chan2TXT maximus-bridge-stt DOM bridge when present. */
function transcribePcm16ViaMaximusBridge(win, pcm16, lang = 'es', timeoutMs = 45000, modelId = 'onnx-community/whisper-small') {
    return new Promise(resolve => {
        const Ev = typeof win?.CustomEvent === 'function' ? win.CustomEvent : (typeof CustomEvent === 'function' ? CustomEvent : null);
        if (!win || typeof win.dispatchEvent !== 'function' || typeof win.addEventListener !== 'function' || !Ev) {
            resolve({ ok: false, unavailable: true, error: 'bridge unavailable' });
            return;
        }
        const requestId = `st_stt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const eventRes = `maximus-bridge-stt-res-${requestId}`;
        let settled = false;
        let timer = null;
        const finish = payload => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            win.removeEventListener?.(eventRes, onRes);
            resolve(payload || { ok: false, error: 'empty response' });
        };
        const onRes = ev => finish(ev?.detail);
        win.addEventListener(eventRes, onRes);
        timer = setTimeout(() => finish({ ok: false, timeout: true, error: 'bridge timeout' }), timeoutMs);
        if (typeof timer?.unref === 'function') timer.unref();
        win.dispatchEvent(new Ev('maximus-bridge-stt', {
            detail: {
                requestId,
                op: 'transcribe',
                pcm16B64: pcm16ToBase64(pcm16),
                language: lang || 'es',
                modelId: modelId || 'onnx-community/whisper-small'
            }
        }));
    });
}

let inPageHfSpaceCooldownUntil = 0;
const HF_GRADIO_SPACES = Object.freeze([
    'https://hf-audio-whisper-large-v3-turbo.hf.space',
    'https://hf-audio-whisper-large-v3.hf.space'
]);

async function queryGradioWhisperSpace(base, mp, requestFn, fetchFn) {
    const upResp = await fetchFn(`${base}/gradio_api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': mp.contentType },
        body: mp.body,
        credentials: 'omit'
    });
    if (!upResp?.ok) {
        return { ok: false, error: `HF upload HTTP ${upResp?.status || 0}` };
    }
    const uploaded = typeof upResp.json === 'function' ? await upResp.json() : JSON.parse(await upResp.text());
    const serverPath = Array.isArray(uploaded) ? uploaded[0] : '';
    if (!serverPath) return { ok: false, error: 'HF upload empty' };

    const callBody = JSON.stringify({ data: [{ path: serverPath, meta: { _type: 'gradio.FileData' } }, 'transcribe'] });
    const callResp = await fetchFn(`${base}/gradio_api/call/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: callBody,
        credentials: 'omit'
    });
    if (!callResp?.ok) {
        return { ok: false, error: `HF call HTTP ${callResp?.status || 0}` };
    }
    const callJson = typeof callResp.json === 'function' ? await callResp.json() : JSON.parse(await callResp.text());
    const eventId = callJson?.event_id;
    if (!eventId) return { ok: false, error: 'HF missing event_id' };

    const sseUrl = `${base}/gradio_api/call/transcribe/${eventId}`;
    let sseText = '';
    let sseStatus = 0;
    try {
        const sseResp = await fetchFn(sseUrl, { method: 'GET', credentials: 'omit' });
        sseStatus = sseResp?.status || 0;
        if (sseResp?.ok) sseText = await sseResp.text();
    } catch {}
    if (!sseText && typeof requestFn === 'function') {
        const res = await requestFn(sseUrl, { method: 'GET', anonymous: true, timeout: 45000 }).catch(() => null);
        sseStatus = res?.status || 0;
        sseText = res?.text || '';
    }
    if (sseStatus !== 200 || !sseText) {
        return { ok: false, error: `HF stream HTTP ${sseStatus}` };
    }
    if (/event:\s*error/i.test(sseText)) {
        return { ok: false, quotaError: true, error: 'HF ZeroGPU quota exhausted' };
    }
    const match = sseText.match(/event:\s*complete[\s\S]*?data:\s*(\[[\s\S]*?\])(?:\n|$)/);
    if (!match) return { ok: false, error: 'HF stream incomplete' };
    const arr = JSON.parse(match[1]);
    return { ok: true, text: String(arr?.[0] || '').trim() };
}

/** Transcribe a 16kHz PCM16 slice via public Hugging Face Gradio Whisper Spaces as final serverless fallback. */
async function transcribePcm16ViaHfSpace(pcm16, requestFn = gmRequest, win = typeof window !== 'undefined' ? window : null) {
    if (Date.now() < inPageHfSpaceCooldownUntil) {
        return { ok: false, error: 'hf_space cooldown' };
    }
    const mp = buildMultipartWav(encodeWavFromPcm16(pcm16, 16000), 'files', 'audio.wav');
    const fetchFn = typeof win?.fetch === 'function' ? win.fetch.bind(win) : (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) {
        return { ok: false, error: 'fetch unavailable' };
    }

    let lastErr = 'HF Space error';
    let quotaHits = 0;
    for (let i = 0; i < HF_GRADIO_SPACES.length; i++) {
        try {
            const res = await queryGradioWhisperSpace(HF_GRADIO_SPACES[i], mp, requestFn, fetchFn);
            if (res?.ok) return res;
            if (res?.quotaError) quotaHits++;
            if (res?.error) lastErr = res.error;
        } catch (err) {
            lastErr = String(err?.message || err || 'HF Space error');
        }
    }
    if (quotaHits === HF_GRADIO_SPACES.length) {
        inPageHfSpaceCooldownUntil = Date.now() + 15 * 60 * 1000;
    }
    return { ok: false, error: lastErr };
}

function downsampleFloat32To16k(input, srcRate) {
    if (!srcRate || srcRate === 16000) return input;
    const ratio = srcRate / 16000;
    const outLen = Math.max(1, Math.round(input.length / ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
        const idx = i * ratio;
        const lo = Math.floor(idx);
        const hi = Math.min(lo + 1, input.length - 1);
        const frac = idx - lo;
        out[i] = input[lo] * (1 - frac) + input[hi] * frac;
    }
    return out;
}

const aiLineTransCache = new Map();

const INPAGE_COMMON_SHORT_RE = /^(?:el|la|lo|le|un|de|en|es|se|si|no|ya|mi|tu|su|al|me|te|to|of|in|on|is|it|at|as|by|be|we|he|or|an|so|if|do|go|up|my)$/i;

function stripInPageOverlap(prevText, nextText) {
    const prev = String(prevText || '').trim();
    const next = String(nextText || '').trim();
    if (!prev || !next) return next;
    const norm = w => String(w || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, '');
    const pw = prev.split(/\s+/);
    const nw = next.split(/\s+/);
    const maxK = Math.min(10, pw.length, nw.length);
    for (let k = maxK; k >= 1; k--) {
        let match = true;
        for (let j = 0; j < k; j++) {
            const a = norm(pw[pw.length - k + j]);
            const b = norm(nw[j]);
            if (!a || a !== b) {
                match = false;
                break;
            }
        }
        if (match) return nw.slice(k).join(' ').trim();
    }
    for (let k = maxK; k >= 2; k--) {
        const prevAnchor = norm(pw[pw.length - k]);
        const nextFirst = norm(nw[0]);
        if (nextFirst.length >= 2 && prevAnchor.length > nextFirst.length && prevAnchor.endsWith(nextFirst)) {
            let tailMatch = true;
            for (let j = 1; j < k; j++) {
                const a = norm(pw[pw.length - k + j]);
                const b = norm(nw[j]);
                if (!a || a !== b) {
                    tailMatch = false;
                    break;
                }
            }
            if (tailMatch) return nw.slice(k).join(' ').trim();
        }
    }
    const prevLastRaw = pw[pw.length - 1].replace(/[.,!?;:…]+$/u, '');
    const prevLast = norm(prevLastRaw);
    const nextFirstRaw = nw[0];
    const nextFirst = norm(nextFirstRaw);
    if (
        nextFirst.length >= 2 &&
        !INPAGE_COMMON_SHORT_RE.test(nextFirst) &&
        prevLast.length >= nextFirst.length + 2 &&
        prevLast.endsWith(nextFirst)
    ) {
        const leadPunct = nextFirstRaw.match(/^[¿¡"'(\[«]+/u)?.[0] || '';
        const trailPunct = nextFirstRaw.match(/[.,!?;:…]+$/u)?.[0] || '';
        const healed = nw.slice();
        healed[0] = `${leadPunct}${prevLastRaw}${trailPunct}`;
        return healed.join(' ').trim();
    }
    return next;
}

function findInPageSilenceCut(chunks, searchFrom, searchTo, fallbackSample) {
    const from = Math.floor(Number(searchFrom) || 0);
    const to = Math.floor(Number(searchTo) || 0);
    if (!Array.isArray(chunks) || !chunks.length || to - from < 512) return fallbackSample;
    const len = to - from;
    const buf = new Float32Array(len);
    let copied = false;
    for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        if (!c?.pcm || c.end <= from || c.start >= to) continue;
        const a = Math.max(from, c.start);
        const b = Math.min(to, c.end);
        if (b > a) {
            buf.set(c.pcm.subarray(a - c.start, b - c.start), a - from);
            copied = true;
        }
    }
    if (!copied) return fallbackSample;
    let bestSample = fallbackSample;
    let bestRms = Infinity;
    for (let off = 0; off + 512 <= len; off += 256) {
        let sum = 0;
        for (let k = 0; k < 512; k++) {
            const s = buf[off + k];
            sum += s * s;
        }
        const rms = Math.sqrt(sum / 512);
        if (rms < bestRms) {
            bestRms = rms;
            bestSample = from + off + 256;
        }
    }
    return bestSample;
}

const ES_HINT_WORDS_RE = /\b(?:el|la|los|las|de|del|en|con|para|por|una|uno|unos|unas|como|este|esta|esto|ese|esa|tu|tus|su|sus|todo|toda|todos|eres|soy|somos|son|que|pero|porque|cuando|donde|quien|siempre|nunca|favor|alma|vida|voz|escucha|historia|resumen|capitulo|explicacion|entrevista|completo|completa|gente|amigos|vamos|quiero|puedes|hacer|tener|saber|verdad|mejor|aqui|ahora|hoy|nuevo|nueva|español|espanol|subtitulos|consciencia|ejercicio|usalo)\b/gi;
const EN_HINT_WORDS_RE = /\b(?:the|and|with|for|from|this|that|these|those|your|our|their|you|are|was|were|have|has|will|can|not|about|into|through|how|what|why|when|who|official|scene|speech|explained|review)\b/gi;
const FR_HINT_WORDS_RE = /\b(?:le|les|des|une|dans|pour|avec|vous|nous|est|sont|tout|fait|mais|comment|pourquoi|avec)\b/gi;
const DE_HINT_WORDS_RE = /\b(?:der|die|das|und|mit|für|von|nicht|ist|sind|wie|was|warum|wenn|ich|wir)\b/gi;

/** Score Spanish/English/French/German text signals conservatively; returns '' on ambiguous titles so Acoustic LID can decide. */
function detectTextLanguageHint(titleText = '', descText = '') {
    const t = String(titleText || '').trim();
    const d = String(descText || '').trim();
    if (!t && !d) return '';
    const count = (txt, re, weight) => {
        if (!txt) return 0;
        const m = txt.match(re);
        return m ? m.length * weight : 0;
    };
    const esDiacritics = (t.match(/[áéíóúñü¿¡]/gi)?.length || 0) * 2 + (d.match(/[áéíóúñü¿¡]/gi)?.length || 0);
    const scores = {
        es: esDiacritics + count(t, ES_HINT_WORDS_RE, 2) + count(d, ES_HINT_WORDS_RE, 1),
        en: count(t, EN_HINT_WORDS_RE, 2) + count(d, EN_HINT_WORDS_RE, 1),
        fr: (t.match(/[àâçèêëîïôùûüÿœ]/gi)?.length || 0) * 2 + count(t, FR_HINT_WORDS_RE, 2) + count(d, FR_HINT_WORDS_RE, 1),
        de: (t.match(/[äöüß]/gi)?.length || 0) * 2 + count(t, DE_HINT_WORDS_RE, 2) + count(d, DE_HINT_WORDS_RE, 1)
    };
    const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    const [topLang, topScore] = ranked[0];
    const secondScore = ranked[1]?.[1] || 0;
    if (topScore >= 2 && topScore >= secondScore + 2) return topLang;
    return '';
}

function collectDomVideoTextHints(player, doc, resp) {
    const titleParts = [
        resp?.videoDetails?.title,
        player?.getVideoData?.()?.title,
        doc?.querySelector?.('ytd-reel-video-renderer[is-active] h2, ytd-reel-video-renderer[is-active] .ytShortsVideoTitleViewModelHost, ytd-reel-video-renderer[is-active] [class*="Title"]')?.textContent,
        doc?.querySelector?.('ytd-watch-metadata h1, #title h1 yt-formatted-string, .ytp-title-link')?.textContent,
        doc?.querySelector?.('meta[name="title"]')?.getAttribute?.('content'),
        doc?.title
    ];
    const title = titleParts.find(s => String(s || '').trim() && !/^(?:#?shorts?\s*-\s*)?youtube$/i.test(String(s || '').trim())) || '';
    const descParts = [
        resp?.videoDetails?.shortDescription,
        doc?.querySelector?.('ytd-watch-metadata #description-inline-expander, ytd-reel-video-renderer[is-active] #channel-name')?.textContent
    ];
    const desc = descParts.filter(Boolean).join(' ').slice(0, 500);
    return { title: String(title || '').trim(), desc: String(desc || '').trim() };
}

function inferVideoSpokenLang(player, doc, win, fallbackLang = '', overrideAudioLang = '') {
    const manualLang = (overrideAudioLang || readPreferredAiAudioLang(doc)).toLowerCase();
    if (manualLang && manualLang !== 'auto') {
        return normalizeBaseLang(manualLang) || manualLang;
    }
    try {
        const pr = player?.getPlayerResponse?.();
        const initPr = win?.ytInitialPlayerResponse;
        const activeVid = getActiveVideoIdSafe(player, win);
        const usableInit = initPr && (!activeVid || !initPr?.videoDetails?.videoId || initPr.videoDetails.videoId === activeVid)
            ? initPr
            : null;
        const resp = pr || usableInit || null;
        const captionTracks = resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks ||
            player?.getAudioTrack?.()?.captionTracks ||
            [];
        const detected = detectVideoAudioLang({
            activeAudioTrack: player?.getAudioTrack?.(),
            availableAudioTracks: player?.getAvailableAudioTracks?.(),
            playerResponse: resp,
            captionTracks
        });
        if (detected) return detected;

        const { title, desc } = collectDomVideoTextHints(player, doc, resp);
        const hinted = detectTextLanguageHint(title, desc);
        if (hinted) return hinted;
    } catch {}
    return fallbackLang ? (normalizeBaseLang(fallbackLang) || '') : '';
}

function isConfirmedTargetLanguage(text, wantBase) {
    const t = String(text || '').trim();
    if (!t || !wantBase) return false;
    if (wantBase === 'es') {
        const enHits = (t.match(/\b(?:the|and|that|this|with|for|you|are|was|were|have|has|from|what|not|but|they|your|all|can|will|is|it|be|do|don't|he|she|we|i'm|it's|skinny|doctor)\b/gi) || []).length;
        if (enHits > 0) return false;
        if (/[áéíóúñ¿¡]/i.test(t)) return true;
        const esHits = (t.match(/\b(?:que|de|la|el|en|los|las|para|por|con|como|pero|más|este|esta|una|unos|unas|tu|su|alma|vida|voz|muy|flaco|hola|gracias|todo|todos|están|soy|eres)\b/gi) || []).length;
        return esHits >= 2;
    }
    return false;
}

async function translateAiTextImmediate(text, wantBase, requestFn = gmRequest, sourceLang = 'auto') {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    const rawTl = String(wantBase || '').trim().toLowerCase();
    if (!clean || rawTl === 'none' || rawTl === 'raw') return clean;
    const tl = normalizeBaseLang(wantBase) || 'es';
    const apiTl = tl === 'zh' ? 'zh-CN' : tl;

    const spokenBase = normalizeBaseLang(sourceLang);
    if (spokenBase === tl && isConfirmedTargetLanguage(clean, tl)) {
        return clean;
    }
    if (isConfirmedTargetLanguage(clean, tl)) {
        return clean;
    }

    const cacheKey = `${apiTl}:${clean}`;
    if (aiLineTransCache.has(cacheKey)) {
        return aiLineTransCache.get(cacheKey);
    }

    try {
        const out = await translateCueBatch({
            texts: [clean],
            sourceLang: 'auto',
            targetLang: apiTl,
            requestFn
        });
        const translatedLine = String(out?.[0] || '').trim() || clean;
        if (translatedLine) {
            setBoundedCache(aiLineTransCache, cacheKey, translatedLine, 200);
        }
        return translatedLine;
    } catch {
        return clean;
    }
}

function startInPageSttFallback({
    player,
    video,
    videoId,
    wantBase,
    doc,
    win,
    requestFn,
    showLine,
    onFatalError
}) {
    const ctrl = getFallbackCtrl(win);
    let stopped = false;
    let busy = false;
    let attached = false;
    let bridgeDead = false;
    let proc = null;
    let src = null;
    let mute = null;
    let connected = false;
    let transSeq = 0;

    const SR = 16000;
    const MIN_SPEECH = Math.round(SR * 1.1);
    const MAX_WINDOW = Math.round(SR * 3.4);
    const PAUSE_END = Math.round(SR * 0.38);
    const OVERLAP = Math.round(SR * 0.45);

    let buf = [];
    let totalSamples = 0;
    let speechEndSample = -1;
    let winStartSample = null;
    let noiseFloor = 0.0015;
    let prevRawLine = '';
    let zeroBatches = 0;

    const readTracks = () => {
        try {
            const s = video.captureStream ? video.captureStream() : video.mozCaptureStream?.();
            const tracks = (s?.getAudioTracks?.() || []).filter(t => t?.readyState !== 'ended');
            if (tracks.length) return tracks;
        } catch {}
        try {
            const MS = win?.MediaStream || (typeof MediaStream === 'function' ? MediaStream : null);
            if (MS && video.srcObject instanceof MS) {
                const tracks = (video.srcObject.getAudioTracks?.() || []).filter(t => t?.readyState !== 'ended');
                if (tracks.length) return tracks;
            }
        } catch {}
        return [];
    };

    const flushWindow = async (fromSample, toSample, isCut) => {
        if (stopped || busy || ctrl.whisperVid !== videoId || ctrl.activeVid !== videoId) return;
        const endSample = isCut
            ? findInPageSilenceCut(buf, Math.max(fromSample + Math.round(SR * 1.0), toSample - Math.round(SR * 1.2)), toSample - Math.round(SR * 0.15), toSample)
            : toSample;
        const winLen = endSample - fromSample;
        if (winLen < MIN_SPEECH) return;

        busy = true;
        try {
            const merged = new Float32Array(winLen);
            for (let i = 0; i < buf.length; i++) {
                const c = buf[i];
                if (c.end <= fromSample || c.start >= endSample) continue;
                const a = Math.max(fromSample, c.start);
                const b = Math.min(endSample, c.end);
                merged.set(c.pcm.subarray(a - c.start, b - c.start), a - fromSample);
            }

            const newStart = isCut
                ? findInPageSilenceCut(buf, Math.max(fromSample + Math.round(SR * 0.8), endSample - Math.round(SR * 0.6)), endSample, Math.max(0, endSample - OVERLAP))
                : endSample;
            buf = buf.filter(c => c.end > newStart);
            winStartSample = isCut ? newStart : null;
            if (!isCut) speechEndSample = -1;

            const pcm16 = float32ToPcm16(merged);
            const hasBridge = doc?.documentElement?.dataset?.maximusBridge === '1';
            const spokenLang = inferVideoSpokenLang(player, doc, win, wantBase);
            let res = null;
            if (!bridgeDead) {
                res = await transcribePcm16ViaMaximusBridge(win, pcm16, spokenLang, hasBridge ? 45000 : 1200);
                if (!res?.ok && (res?.timeout || res?.unavailable)) {
                    bridgeDead = true;
                }
            }
            if ((!res || !res.ok) && typeof win?.fetch === 'function') {
                res = await transcribePcm16ViaHfSpace(pcm16, requestFn, win);
            }
            if (stopped || ctrl.whisperVid !== videoId || ctrl.activeVid !== videoId) return;
            const curVid = getActiveVideoIdSafe(player, win);
            if (curVid && curVid !== videoId) return;

            const cleaned = cleanInPageWhisperText(res?.text || '');
            if (!cleaned) return;
            const spokenForLine = isCut && prevRawLine
                ? (stripInPageOverlap(prevRawLine, cleaned) || cleaned)
                : cleaned;
            prevRawLine = isCut ? cleaned : '';

            const mySeq = ++transSeq;
            const finalLine = await translateAiTextImmediate(spokenForLine, wantBase, requestFn, spokenLang);
            if (
                stopped ||
                mySeq !== transSeq ||
                ctrl.whisperVid !== videoId ||
                ctrl.activeVid !== videoId
            ) {
                return;
            }
            const postVid = getActiveVideoIdSafe(player, win);
            if (postVid && postVid !== videoId) return;

            ctrl.hasReceivedWhisperCaption = true;
            syncAiSubtitleButtonState(doc, win);
            showLine(finalLine || spokenForLine, 5000, { mode: isCut ? 'cut' : 'final' });
        } finally {
            busy = false;
        }
    };

    const attachAudioGraph = () => {
        if (stopped || attached || video.paused || video.ended) return false;
        const Ctx = win?.AudioContext || win?.webkitAudioContext || (typeof AudioContext === 'function' ? AudioContext : null);
        if (!Ctx) return false;

        let ctx = video.__supratubeInPageAudioCtx || null;
        if (ctx?.state === 'closed') ctx = null;
        if (!ctx) {
            try { ctx = new Ctx({ sampleRate: SR }); } catch { ctx = new Ctx(); }
            video.__supratubeInPageAudioCtx = ctx;
        }

        const MS = win?.MediaStream || (typeof MediaStream === 'function' ? MediaStream : null);
        const tracks = readTracks();
        let usedElementSrc = false;
        if (tracks.length && MS && typeof ctx.createMediaStreamSource === 'function') {
            try {
                src = ctx.createMediaStreamSource(new MS(tracks));
            } catch {
                src = null;
            }
        }
        if (!src && typeof ctx.createMediaElementSource === 'function') {
            try {
                src = video.__supratubeMediaElemSrc || ctx.createMediaElementSource(video);
                video.__supratubeMediaElemSrc = src;
                src.connect(ctx.destination);
                usedElementSrc = true;
            } catch {
                src = null;
            }
        }
        if (!src || typeof ctx.createScriptProcessor !== 'function') {
            onFatalError?.('sin pista de audio');
            return false;
        }

        if (ctx.state === 'suspended') {
            ctx.resume?.().catch?.(() => {});
        }
        proc = ctx.createScriptProcessor(4096, 1, 1);
        mute = ctx.createGain();
        mute.gain.value = 0;
        mute.connect(ctx.destination);

        const tryRefreshCaptureSrc = () => {
            if (usedElementSrc || stopped) return;
            const fresh = readTracks();
            if (!fresh.length || !MS) return;
            try {
                if (connected) src.disconnect(proc);
                src = ctx.createMediaStreamSource(new MS(fresh));
                if (connected) src.connect(proc);
            } catch {}
        };

        proc.onaudioprocess = ev => {
            if (stopped || ctrl.whisperVid !== videoId || ctrl.activeVid !== videoId) return;
            if (video.paused || video.ended) {
                buf = [];
                winStartSample = null;
                speechEndSample = -1;
                return;
            }
            const raw = ev.inputBuffer.getChannelData(0);
            const pcm = downsampleFloat32To16k(new Float32Array(raw), ctx.sampleRate || SR);
            let sum = 0;
            for (let j = 0; j < pcm.length; j++) sum += pcm[j] * pcm[j];
            const rms = Math.sqrt(sum / Math.max(1, pcm.length));
            if (rms < 0.00001 && !video.muted && (video.volume ?? 1) > 0) {
                zeroBatches++;
                if (zeroBatches >= 12) {
                    zeroBatches = 0;
                    tryRefreshCaptureSrc();
                }
            } else {
                zeroBatches = 0;
            }

            const start = totalSamples;
            const end = totalSamples + pcm.length;
            buf.push({ start, end, pcm });
            totalSamples = end;

            const recent = speechEndSample > 0 && end - speechEndSample <= Math.round(SR * 0.3);
            const clampedFloor = Math.min(0.015, Math.max(0.0012, noiseFloor));
            const startThresh = Math.max(0.0032, clampedFloor * 2.2);
            const holdThresh = Math.max(0.0020, clampedFloor * 1.45);
            const isSpeech = rms > startThresh || (recent && rms > holdThresh);
            if (!isSpeech || rms <= 0.015) {
                noiseFloor = Math.min(0.015, Math.max(0.0012, clampedFloor * 0.94 + rms * 0.06));
            }
            if (isSpeech) {
                if (winStartSample === null) winStartSample = Math.max(0, start - Math.round(SR * 0.25));
                speechEndSample = end;
            }
            const keepAfter = Math.min(winStartSample ?? start, Math.max(0, end - MAX_WINDOW - SR));
            while (buf.length && buf[0].end < keepAfter) buf.shift();

            if (!busy && winStartSample !== null && speechEndSample > winStartSample) {
                const winLen = end - winStartSample;
                const sinceSpeech = end - speechEndSample;
                if (sinceSpeech >= PAUSE_END && winLen >= MIN_SPEECH) {
                    void flushWindow(winStartSample, Math.min(end, speechEndSample + Math.round(SR * 0.2)), false);
                } else if (winLen >= MAX_WINDOW) {
                    void flushWindow(winStartSample, end, true);
                }
            }
        };

        src.connect(proc);
        proc.connect(mute);
        connected = true;
        attached = true;
        return true;
    };

    const onPlayAttach = () => {
        if (stopped) return;
        if (ctxResumeOnly()) return;
        attachAudioGraph();
    };
    const ctxResumeOnly = () => {
        const ctx = video.__supratubeInPageAudioCtx;
        if (attached && ctx?.state === 'suspended') {
            ctx.resume?.().catch?.(() => {});
            return true;
        }
        return false;
    };

    video?.addEventListener?.('play', onPlayAttach, { passive: true });
    if (!video?.paused && !video?.ended) {
        attachAudioGraph();
    }

    return () => {
        stopped = true;
        transSeq++;
        video?.removeEventListener?.('play', onPlayAttach);
        if (proc) {
            proc.onaudioprocess = null;
            if (connected) {
                try { src?.disconnect?.(proc); } catch {}
                try { proc.disconnect(mute); } catch {}
                connected = false;
            }
        }
        buf = [];
    };
}

function stReadU32(u8, off) {
    return (((u8[off] << 24) >>> 0) + ((u8[off + 1] << 16) >>> 0) + (u8[off + 2] << 8) + u8[off + 3]) >>> 0;
}

function stScanMp4Boxes(u8, start, end, onBox) {
    let off = start;
    while (off + 8 <= end) {
        let sz = stReadU32(u8, off);
        const tag = String.fromCharCode(u8[off + 4], u8[off + 5], u8[off + 6], u8[off + 7]);
        let hdr = 8;
        if (sz === 1) {
            if (off + 16 > end) break;
            sz = stReadU32(u8, off + 8) * 4294967296 + stReadU32(u8, off + 12);
            hdr = 16;
        } else if (sz === 0) {
            sz = end - off;
        }
        if (sz < hdr || off + sz > end) break;
        if (onBox(tag, off, off + hdr, off + sz) === true) return true;
        off += sz;
    }
    return false;
}

/** Parse media timescale from an fMP4 init segment (moov -> trak -> mdia -> mdhd). */
function parseMp4Timescale(u8) {
    const buf = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || 0);
    if (buf.length < 24) return 0;
    let found = 0;
    const walk = (s, e) => {
        stScanMp4Boxes(buf, s, e, (tag, _bs, ps, pe) => {
            if (tag === 'mdhd' && ps + 16 <= pe) {
                const ver = buf[ps];
                const tsOff = ver === 1 ? ps + 20 : ps + 12;
                if (tsOff + 4 <= pe) {
                    const ts = stReadU32(buf, tsOff);
                    if (ts > 0) {
                        found = ts;
                        return true;
                    }
                }
            } else if (tag === 'moov' || tag === 'trak' || tag === 'mdia') {
                walk(ps, pe);
                if (found > 0) return true;
            }
            return false;
        });
    };
    walk(0, buf.length);
    return found;
}

/** Parse baseMediaDecodeTime in seconds from an fMP4 media segment (moof -> traf -> tfdt). */
function parseMp4TfdtSec(u8, timescale = 48000) {
    const buf = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || 0);
    if (buf.length < 24 || !timescale) return null;
    let found = null;
    const walk = (s, e) => {
        stScanMp4Boxes(buf, s, e, (tag, _bs, ps, pe) => {
            if (tag === 'tfdt' && ps + 8 <= pe) {
                const ver = buf[ps];
                const val = ver === 1 && ps + 12 <= pe
                    ? stReadU32(buf, ps + 4) * 4294967296 + stReadU32(buf, ps + 8)
                    : stReadU32(buf, ps + 4);
                found = +(val / timescale).toFixed(3);
                return true;
            } else if (tag === 'moof' || tag === 'traf') {
                walk(ps, pe);
                if (found !== null) return true;
            }
            return false;
        });
    };
    walk(0, buf.length);
    return found;
}

/** Parse DASH MP4 'sidx' SegmentIndexBox into torrent-addressable timed byte ranges. */
function parseMp4SidxFragments(u8, sidxOffsetInFile = 0) {
    const buf = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || 0);
    if (buf.length < 28) return null;
    let parsed = null;
    stScanMp4Boxes(buf, 0, buf.length, (tag, bs, ps, pe) => {
        if (tag !== 'sidx' || ps + 20 > pe) return false;
        const ver = buf[ps];
        let p = ps + 8; // skip version+flags (4) and reference_ID (4)
        const timescale = stReadU32(buf, p);
        p += 4;
        if (!timescale) return true;
        let earliestPts = 0;
        let firstOffset = 0;
        if (ver === 0) {
            if (p + 8 > pe) return true;
            earliestPts = stReadU32(buf, p);
            firstOffset = stReadU32(buf, p + 4);
            p += 8;
        } else {
            if (p + 16 > pe) return true;
            earliestPts = stReadU32(buf, p) * 4294967296 + stReadU32(buf, p + 4);
            firstOffset = stReadU32(buf, p + 8) * 4294967296 + stReadU32(buf, p + 12);
            p += 16;
        }
        if (p + 4 > pe) return true;
        p += 2; // reserved
        const refCount = (buf[p] << 8) | buf[p + 1];
        p += 2;

        const boxSize = pe - bs;
        let byteCursor = Number(sidxOffsetInFile) + bs + boxSize + firstOffset;
        let timeCursor = earliestPts;
        const fragments = [];
        for (let i = 0; i < refCount && p + 12 <= pe; i++) {
            const w0 = stReadU32(buf, p);
            const dur = stReadU32(buf, p + 4);
            p += 12;
            const refType = (w0 >>> 31) & 1;
            const refSize = w0 & 0x7fffffff;
            if (refSize <= 0) continue;
            if (refType === 0) {
                const startSec = +(timeCursor / timescale).toFixed(3);
                const endSec = +((timeCursor + dur) / timescale).toFixed(3);
                fragments.push({
                    index: fragments.length,
                    startSec,
                    endSec,
                    byteStart: byteCursor,
                    byteEnd: byteCursor + refSize - 1
                });
                timeCursor += dur;
            }
            byteCursor += refSize;
        }
        parsed = { timescale, refCount, fragments };
        return true;
    });
    return parsed?.fragments?.length ? parsed : null;
}

function stSplitMp4InitAndMedia(u8) {
    if (!u8 || u8.length < 16) return null;
    let sawMoov = false;
    let hasInitTag = false;
    let initEnd = 0;
    stScanMp4Boxes(u8, 0, u8.length, (tag, bs, _ps, pe) => {
        if (tag === 'ftyp' || tag === 'moov') {
            hasInitTag = true;
            if (tag === 'moov') sawMoov = true;
            initEnd = pe;
            return false;
        }
        if (hasInitTag && (tag === 'styp' || tag === 'sidx' || tag === 'moof' || tag === 'mdat' || tag === 'emsg')) {
            if (initEnd === 0) initEnd = bs;
            return true;
        }
        return true;
    });
    if (!sawMoov || initEnd <= 0) return null;
    return { init: u8.slice(0, initEnd), media: initEnd < u8.length ? u8.slice(initEnd) : null };
}

function stReadEbmlVint(u8, off) {
    if (off >= u8.length) return null;
    const first = u8[off];
    if (!first) return null;
    let len = 1;
    let mask = 0x80;
    while (len <= 8 && (first & mask) === 0) {
        mask >>= 1;
        len++;
    }
    if (len > 8 || off + len > u8.length) return null;
    let val = first & (mask - 1);
    let allOnes = (first & (mask - 1)) === (mask - 1);
    for (let i = 1; i < len; i++) {
        val = val * 256 + u8[off + i];
        if (u8[off + i] !== 0xff) allOnes = false;
    }
    return { len, value: allOnes ? -1 : val };
}

function stReadEbmlId(u8, off) {
    if (off >= u8.length) return null;
    const first = u8[off];
    if (!first) return null;
    let len = 1;
    let mask = 0x80;
    while (len <= 4 && (first & mask) === 0) {
        mask >>= 1;
        len++;
    }
    if (len > 4 || off + len > u8.length) return null;
    let id = 0;
    for (let i = 0; i < len; i++) id = id * 256 + u8[off + i];
    return { len, id };
}

function stReadUintBE(u8, off, len) {
    let v = 0;
    for (let i = 0; i < len; i++) v = v * 256 + u8[off + i];
    return v;
}

/** Parse EBML TimecodeScale (ns per tick) from a WebM init segment (default 1,000,000 ns = 1 ms). */
function parseWebmTimecodeScale(u8) {
    const buf = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || 0);
    if (buf.length < 8) return 1000000;
    const limit = Math.min(buf.length, 4096);
    for (let i = 0; i + 4 < limit; i++) {
        if (buf[i] === 0x2a && buf[i + 1] === 0xd7 && buf[i + 2] === 0xb1) {
            const sz = stReadEbmlVint(buf, i + 3);
            if (sz && sz.value >= 1 && sz.value <= 8 && i + 3 + sz.len + sz.value <= buf.length) {
                const val = stReadUintBE(buf, i + 3 + sz.len, sz.value);
                if (val > 0) return val;
            }
        }
    }
    return 1000000;
}

function stFindWebmClusterOffset(u8) {
    if (!u8 || u8.length < 4) return -1;
    for (let i = 0; i + 4 <= u8.length; i++) {
        if (u8[i] === 0x1f && u8[i + 1] === 0x43 && u8[i + 2] === 0xb6 && u8[i + 3] === 0x75) {
            return i;
        }
    }
    return -1;
}

/** Parse Cluster Timecode in seconds from a WebM media segment. */
function parseWebmClusterStartSec(u8, tcScale = 1000000) {
    const buf = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || 0);
    const cOff = stFindWebmClusterOffset(buf);
    if (cOff < 0) return null;
    const cSz = stReadEbmlVint(buf, cOff + 4);
    if (!cSz) return null;
    let p = cOff + 4 + cSz.len;
    const limit = Math.min(buf.length, p + 64);
    while (p + 2 < limit) {
        const eid = stReadEbmlId(buf, p);
        if (!eid) break;
        const esz = stReadEbmlVint(buf, p + eid.len);
        if (!esz || esz.value < 0) break;
        const dataStart = p + eid.len + esz.len;
        if (eid.id === 0xe7 && esz.value <= 8 && dataStart + esz.value <= buf.length) {
            const rawTc = stReadUintBE(buf, dataStart, esz.value);
            return +((rawTc * tcScale) / 1e9).toFixed(3);
        }
        p = dataStart + esz.value;
    }
    return null;
}

/** Ensure WebM Segment size encompasses appended Clusters so AudioContext.decodeAudioData reads the full buffer. */
function normalizeWebmSegmentSize(u8) {
    const buf = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8 || 0);
    const limit = Math.min(buf.length - 4, 256);
    for (let i = 0; i <= limit; i++) {
        if (buf[i] === 0x18 && buf[i + 1] === 0x53 && buf[i + 2] === 0x80 && buf[i + 3] === 0x67) {
            const v = stReadEbmlVint(buf, i + 4);
            if (!v || v.value === -1) return buf;
            const dataStart = i + 4 + v.len;
            if (v.value < buf.length - dataStart) {
                const copy = buf.slice();
                const leadMask = 1 << (8 - v.len);
                copy[i + 4] = leadMask | (leadMask - 1);
                for (let k = 1; k < v.len; k++) copy[i + 4 + k] = 0xff;
                return copy;
            }
            return buf;
        }
    }
    return buf;
}

function dedupeBoundaryCueText(prevText = '', nextText = '') {
    const prev = String(prevText || '').trim();
    const next = String(nextText || '').trim();
    if (!prev || !next) return next;
    const prevWords = prev.split(/\s+/).filter(Boolean);
    const nextWords = next.split(/\s+/).filter(Boolean);
    if (!prevWords.length || !nextWords.length) return next;
    const norm = w => String(w || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, '');

    const maxK = Math.min(8, prevWords.length, nextWords.length);
    for (let k = maxK; k >= 1; k--) {
        let match = true;
        for (let i = 0; i < k; i++) {
            if (norm(prevWords[prevWords.length - k + i]) !== norm(nextWords[i])) {
                match = false;
                break;
            }
        }
        if (match) {
            return nextWords.slice(k).join(' ').trim();
        }
    }

    const lastPrev = norm(prevWords[prevWords.length - 1]);
    const firstNext = norm(nextWords[0]);
    if (firstNext.length >= 3 && lastPrev.length > firstNext.length && lastPrev.endsWith(firstNext)) {
        return nextWords.slice(1).join(' ').trim();
    }
    return next;
}

/** Merge newly decoded timed cues for [validStartSec, validEndSec] cleanly into an existing sorted SRT cue array. */
function mergeSrtSegmentCues(existingCues = [], validStartSec = 0, validEndSec = 0, newCues = []) {
    const trimCueWords = (cueObj, prevText, nextText) => {
        if (!Array.isArray(cueObj?.words) || !cueObj.words.length) return;
        const prevWc = String(prevText || '').trim().split(/\s+/).filter(Boolean).length;
        const nextWc = String(nextText || '').trim().split(/\s+/).filter(Boolean).length;
        const dropped = Math.max(0, prevWc - nextWc);
        if (dropped > 0) cueObj.words = cueObj.words.slice(dropped);
    };

    const before = [];
    const after = [];
    for (let i = 0; i < existingCues.length; i++) {
        const c = existingCues[i];
        if (!c || !String(c.text || '').trim()) continue;
        const start = +Math.max(0, Number(c.start) || 0).toFixed(2);
        const end = +Math.max(start + 0.05, Number(c.end) || 0.05).toFixed(2);
        const mid = (start + end) / 2;
        const item = {
            start,
            end,
            text: String(c.text).trim(),
            ...(Array.isArray(c.words) && c.words.length ? { words: c.words } : {})
        };
        if (mid < validStartSec - 0.05) {
            before.push(item);
        } else if (mid > validEndSec + 0.05) {
            after.push(item);
        }
    }
    before.sort((a, b) => a.start - b.start || a.end - b.end);
    after.sort((a, b) => a.start - b.start || a.end - b.end);

    const incoming = [];
    for (let i = 0; i < newCues.length; i++) {
        const c = newCues[i];
        const txt = String(c?.text || '').trim();
        if (!txt) continue;
        const start = +Math.max(0, Number(c.start ?? c.startSec) || 0).toFixed(2);
        const rawEnd = Number(c.end ?? c.endSec);
        const end = +(rawEnd > start ? rawEnd : start + 1.5).toFixed(2);
        incoming.push({
            start,
            end,
            text: txt,
            ...(Array.isArray(c.words) && c.words.length ? { words: c.words } : {})
        });
    }
    incoming.sort((a, b) => a.start - b.start || a.end - b.end);

    if (before.length && incoming.length) {
        const prevCue = before[before.length - 1];
        const firstNew = incoming[0];
        if (prevCue.end >= firstNew.start - 0.6) {
            const origText = firstNew.text;
            const deduped = dedupeBoundaryCueText(prevCue.text, origText);
            if (!deduped) {
                incoming.shift();
            } else if (deduped !== origText) {
                trimCueWords(firstNew, origText, deduped);
                firstNew.text = deduped;
                firstNew.start = +Math.max(firstNew.start, Math.min(firstNew.end - 0.15, prevCue.end)).toFixed(2);
            }
        }
    }

    if (incoming.length && after.length) {
        const lastNew = incoming[incoming.length - 1];
        const nextOld = after[0];
        if (lastNew.end >= nextOld.start - 0.6) {
            const origText = nextOld.text;
            const deduped = dedupeBoundaryCueText(lastNew.text, origText);
            if (!deduped) {
                after.shift();
            } else if (deduped !== origText) {
                trimCueWords(nextOld, origText, deduped);
                nextOld.text = deduped;
                nextOld.start = +Math.max(nextOld.start, Math.min(nextOld.end - 0.15, lastNew.end)).toFixed(2);
            }
        }
    }

    const kept = [...before, ...incoming, ...after];
    kept.sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 0; i < kept.length - 1; i++) {
        if (kept[i].end > kept[i + 1].start && kept[i + 1].start > kept[i].start) {
            kept[i].end = kept[i + 1].start;
        }
    }
    return kept;
}

/** Pick the highest-priority untranscribed MSE segment: current playhead first, otherwise earliest ahead. */
function selectNextPretranscribeSegment(segments = [], doneRanges = [], currentTimeSec = 0) {
    if (!Array.isArray(segments) || !segments.length) return null;
    const isCovered = seg => {
        const s = Number(seg.startSec) || 0;
        const e = Number(seg.endSec) || 0;
        if (e - s <= 0.1) return true;
        for (let i = 0; i < doneRanges.length; i++) {
            const r = doneRanges[i];
            if (r.start <= s + 0.25 && r.end >= e - 0.25) return true;
        }
        return false;
    };

    const cur = Number(currentTimeSec) || 0;
    const uncovered = segments.filter(s => s && !isCovered(s)).sort((a, b) => a.startSec - b.startSec);
    if (!uncovered.length) return null;

    const currentSeg = uncovered.find(s => s.startSec <= cur + 0.35 && s.endSec > cur);
    if (currentSeg) return currentSeg;
    const aheadSeg = uncovered.find(s => s.endSec > cur);
    return aheadSeg || null;
}

const MAX_AI_PARALLEL_WORKERS = 2;
const MAX_DIRECT_AUDIO_BYTES = 5 * 1024 * 1024;
const DIRECT_RANGE_BYTES = 1572864;

/** Resolve active video duration in seconds from DOM <video>, player API, or playerResponse metadata. */
function resolveVideoDurationSec(player, video, win, expectedVideoId = '') {
    const pickPrLen = pr => {
        if (!pr) return 0;
        const prVid = pr.videoDetails?.videoId;
        if (expectedVideoId && prVid && prVid !== expectedVideoId) return 0;
        return pr.videoDetails?.lengthSeconds;
    };
    const candidates = [
        video?.duration,
        player?.getDuration?.(),
        pickPrLen(player?.getPlayerResponse?.()),
        pickPrLen(win?.ytInitialPlayerResponse)
    ];
    for (let i = 0; i < candidates.length; i++) {
        const n = Number(candidates[i]);
        if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
}

/** Sum unique covered seconds inside [0, durationSec] from an array of { start, end } ranges. */
function computeCoveredSeconds(doneRanges = [], durationSec = 0) {
    if (!Array.isArray(doneRanges) || !doneRanges.length) return 0;
    const cap = durationSec > 0 ? durationSec : Infinity;
    const sorted = [];
    for (let i = 0; i < doneRanges.length; i++) {
        const s = Math.max(0, Number(doneRanges[i]?.start) || 0);
        const e = Math.min(cap, Number(doneRanges[i]?.end) || 0);
        if (e > s) sorted.push([s, e]);
    }
    if (!sorted.length) return 0;
    sorted.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let total = 0;
    let curS = sorted[0][0];
    let curE = sorted[0][1];
    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i][0] <= curE + 0.05) {
            if (sorted[i][1] > curE) curE = sorted[i][1];
        } else {
            total += curE - curS;
            curS = sorted[i][0];
            curE = sorted[i][1];
        }
    }
    total += curE - curS;
    return +total.toFixed(3);
}

/** Pick the best direct byte-range audio adaptiveFormat (preferring sidx-indexed MP4 & compact bitrates). */
function selectBestDirectAudioFormat(adaptiveFormats = [], preferredAudioLang = '') {
    if (!Array.isArray(adaptiveFormats) || !adaptiveFormats.length) return null;
    const pref = normalizeBaseLang(preferredAudioLang);
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < adaptiveFormats.length; i++) {
        const f = adaptiveFormats[i];
        const mime = String(f?.mimeType || '');
        const url = String(f?.url || '');
        if (!/^audio\//i.test(mime) || !/^https?:\/\//i.test(url)) continue;
        if (/[?&](?:sabr|ump)=1\b/i.test(url)) continue;
        let score = 0;
        const trackId = f?.audioTrack?.id || '';
        const trLang = extractLangFromAudioTrackId(trackId);
        if (pref && trLang === pref) score += 1000;
        if (f?.audioTrack?.audioIsDefault) score += 500;
        if (!isDubbedAutoAudioTrackId(trackId)) score += 50;
        const hasSidx = /audio\/mp4/i.test(mime) &&
            f?.initRange?.end != null &&
            f?.indexRange?.start != null &&
            f?.indexRange?.end != null;
        if (hasSidx) score += 200;
        if (/audio\/mp4/i.test(mime)) score += 120;
        else if (/audio\/webm/i.test(mime)) score += 100;
        const itag = Number(f?.itag) || 0;
        if (itag === 139) score += 40;
        else if (itag === 140) score += 30;
        else if (itag === 599) score += 20;
        const br = Number(f?.bitrate) || 0;
        if (br >= 40000 && br <= 160000) score += 80;
        else if (br > 0 && br < 256000) score += 40;
        if (score > bestScore) {
            bestScore = score;
            best = f;
        }
    }
    return best;
}

/** Split mono 16kHz Int16Array audio into sequential 10s transcription windows with 0.8s overlap. */
function buildChunkedWindowsFromPcm16(
    pcm16,
    durationSec = 0,
    { winSec = 10, overlapSec = 0.8, sampleRate = 16000 } = {}
) {
    if (!pcm16 || pcm16.length < 256) return [];
    const sr = Math.max(8000, Number(sampleRate) || 16000);
    const totalDur = Math.max(0, Number(durationSec) || (pcm16.length / sr));
    if (totalDur <= 0.05) return [];
    const step = Math.max(2, Number(winSec) || 10);
    const ov = Math.max(0, Number(overlapSec) || 0);
    const windows = [];
    let seq = 0;
    let cursor = 0;
    while (cursor < totalDur - 0.05) {
        const vEnd = Math.min(totalDur, +(cursor + step).toFixed(3));
        const wStart = Math.max(0, +(cursor - ov).toFixed(3));
        const sOff = Math.max(0, Math.round(wStart * sr));
        const eOff = Math.min(pcm16.length, Math.round(vEnd * sr));
        if (eOff - sOff >= 256) {
            windows.push({
                seq: ++seq,
                startSec: +cursor.toFixed(3),
                endSec: +vEnd.toFixed(3),
                validStartSec: +cursor.toFixed(3),
                validEndSec: +vEnd.toFixed(3),
                wStartSec: wStart,
                pcm16Slice: pcm16.subarray(sOff, eOff),
                isDirectPcm: true
            });
        }
        if (vEnd >= totalDur) break;
        cursor = vEnd;
    }
    return windows;
}

/** Partition uncovered audio/torrent segments across 2 background workers (playhead/first-half + second-half). */
function partitionSegmentsForParallelWorkers(segments = [], doneRanges = [], currentTimeSec = 0, inflightSeqs = new Set(), opts = {}) {
    const workerCount = Math.max(1, Math.min(MAX_AI_PARALLEL_WORKERS, Number(opts?.workerCount) || 2));
    const includePast = Boolean(opts?.includePast);

    const emptyResult = () => ({
        worker0Next: null,
        worker1Next: null,
        workerNexts: new Array(workerCount).fill(null),
        firstHalf: [],
        secondHalf: []
    });

    if (!Array.isArray(segments) || !segments.length) return emptyResult();

    const cur = Number(currentTimeSec) || 0;
    const isCovered = seg => {
        const s = Number(seg.startSec) || 0;
        const e = Number(seg.endSec) || 0;
        if (e - s <= 0.1 || (!includePast && e <= cur)) return true;
        for (let i = 0; i < doneRanges.length; i++) {
            const r = doneRanges[i];
            if (r.start <= s + 0.25 && r.end >= e - 0.25) return true;
        }
        return false;
    };

    const pending = segments.filter(s => s && !isCovered(s)).sort((a, b) => a.startSec - b.startSec);
    if (!pending.length) return emptyResult();

    const isBusy = seg => Boolean(inflightSeqs && typeof inflightSeqs.has === 'function' && seg.seq != null && inflightSeqs.has(seg.seq));
    const playheadIdx = Math.max(0, pending.findIndex(s => s.endSec > cur));
    const mid = (pending.length > 8 && !opts?.fullSpread)
        ? Math.min(pending.length - 1, Math.max(1, playheadIdx + 1))
        : Math.ceil(pending.length / 2);
    const firstHalf = pending.slice(0, mid);
    const secondHalf = pending.slice(mid);
    const freeAll = pending.filter(s => !isBusy(s));
    const freeFirst = firstHalf.filter(s => !isBusy(s));
    const freeSecond = secondHalf.filter(s => !isBusy(s));
    const worker0Next = freeAll.find(s => s.startSec <= cur + 0.35 && s.endSec > cur) || freeFirst[0] || freeAll[0] || null;
    const worker1Next =
        freeSecond.find(s => !worker0Next || s.seq !== worker0Next.seq) ||
        freeFirst.find(s => !worker0Next || s.seq !== worker0Next.seq) ||
        null;
    const workerNexts = new Array(workerCount).fill(null);
    workerNexts[0] = worker0Next;
    if (workerCount > 1) workerNexts[1] = worker1Next;

    return { worker0Next, worker1Next, workerNexts, firstHalf, secondHalf };
}

/** Format seconds into standard SubRip timestamp HH:MM:SS,mmm. */
function formatSrtTimestamp(sec = 0) {
    const msTotal = Math.max(0, Math.round((Number(sec) || 0) * 1000));
    const hrs = Math.floor(msTotal / 3600000);
    const mins = Math.floor((msTotal % 3600000) / 60000);
    const secs = Math.floor((msTotal % 60000) / 1000);
    const ms = msTotal % 1000;
    const p2 = n => String(n).padStart(2, '0');
    return `${p2(hrs)}:${p2(mins)}:${p2(secs)},${String(ms).padStart(3, '0')}`;
}

/** Serialize timed cues into a standard SubRip (.srt) string. */
function buildSrtTextFromCues(cues = []) {
    const out = [];
    for (let i = 0; i < cues.length; i++) {
        const c = cues[i];
        const txt = String(c?.text || '').trim();
        if (!txt) continue;
        out.push(`${out.length + 1}\n${formatSrtTimestamp(c.start)} --> ${formatSrtTimestamp(c.end)}\n${txt}`);
    }
    return out.join('\n\n');
}

/** Idempotent fallback MSE audio tap installer when page-hook.js has not already installed __supratubeAudioTap. */
function installAudioBufferTap(win = typeof window !== 'undefined' ? window : null) {
    if (!win || win.__supratubeAudioTap) return win?.__supratubeAudioTap || null;
    const MS = win.MediaSource;
    const SB = win.SourceBuffer;
    if (typeof MS !== 'function' || typeof SB !== 'function') return null;

    const MAX_TAP_BYTES = 14 * 1024 * 1024;
    const entries = [];
    const sbMap = new WeakMap();
    let entrySeq = 0;
    let segSeq = 0;
    let totalTapBytes = 0;

    const snapshotBuffered = tr => {
        const out = [];
        try {
            const len = Number(tr?.length) || 0;
            for (let i = 0; i < len; i++) out.push([Number(tr.start(i)) || 0, Number(tr.end(i)) || 0]);
        } catch {}
        return out;
    };

    const diffBuffered = (before, after) => {
        let best = null;
        for (let i = 0; i < after.length; i++) {
            let chunks = [[after[i][0], after[i][1]]];
            for (let j = 0; j < before.length; j++) {
                const [bs, be] = before[j];
                const next = [];
                for (let k = 0; k < chunks.length; k++) {
                    const [cs, ce] = chunks[k];
                    if (be <= cs || bs >= ce) next.push([cs, ce]);
                    else {
                        if (bs > cs) next.push([cs, Math.min(bs, ce)]);
                        if (be < ce) next.push([Math.max(be, cs), ce]);
                    }
                }
                chunks = next;
            }
            for (let k = 0; k < chunks.length; k++) {
                const [cs, ce] = chunks[k];
                if (ce - cs >= 0.35 && (!best || ce - cs > best.end - best.start)) {
                    best = { start: +cs.toFixed(3), end: +ce.toFixed(3) };
                }
            }
        }
        return best;
    };

    const concatU8 = list => {
        let tot = 0;
        for (let i = 0; i < list.length; i++) tot += list[i].byteLength;
        const out = new Uint8Array(tot);
        let off = 0;
        for (let i = 0; i < list.length; i++) {
            out.set(list[i], off);
            off += list[i].byteLength;
        }
        return out;
    };

    const origAddSb = MS.prototype.addSourceBuffer;
    const origAppend = SB.prototype.appendBuffer;
    if (typeof origAddSb !== 'function' || typeof origAppend !== 'function') return null;

    MS.prototype.addSourceBuffer = function (mimeType) {
        const sb = origAddSb.apply(this, arguments);
        if (sb && /^audio\//i.test(String(mimeType || ''))) {
            const entry = {
                id: ++entrySeq,
                sb,
                mimeType: String(mimeType || ''),
                isMp4: /mp4/i.test(String(mimeType || '')),
                isWebm: /webm/i.test(String(mimeType || '')),
                timescale: 48000,
                timecodeScale: 1000000,
                initSeg: null,
                pendingChunks: [],
                pendingBytes: 0,
                lastBefore: [],
                lastAppendTs: 0,
                videoId: getVideoId(win?.location?.href || ''),
                segments: [],
                boundEnd: false
            };
            entries.push(entry);
            sbMap.set(sb, entry);
        }
        return sb;
    };

    SB.prototype.appendBuffer = function (data) {
        const entry = sbMap.get(this);
        if (entry && data && (data instanceof ArrayBuffer || ArrayBuffer.isView(data))) {
            try {
                const copy = data instanceof ArrayBuffer
                    ? new Uint8Array(data.slice(0))
                    : new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
                if (!entry.pendingChunks.length) entry.lastBefore = snapshotBuffered(this.buffered);
                entry.videoId = getVideoId(win?.location?.href || '') || entry.videoId;
                entry.lastAppendTs = Date.now();
                let mediaPart = copy;
                if (entry.isMp4 && copy.length >= 16) {
                    const split = stSplitMp4InitAndMedia(copy);
                    if (split) {
                        entry.initSeg = split.init;
                        const ts = parseMp4Timescale(split.init);
                        if (ts > 0) entry.timescale = ts;
                        mediaPart = split.media;
                    }
                } else if (entry.isWebm && copy.length >= 8 && copy[0] === 0x1a && copy[1] === 0x45 && copy[2] === 0xdf && copy[3] === 0xa3) {
                    const cOff = stFindWebmClusterOffset(copy);
                    const initSlice = cOff > 0 ? copy.slice(0, cOff) : copy;
                    entry.initSeg = initSlice;
                    entry.timecodeScale = parseWebmTimecodeScale(initSlice);
                    mediaPart = cOff > 0 ? copy.slice(cOff) : null;
                }
                if (mediaPart && mediaPart.byteLength > 0) {
                    entry.pendingChunks.push(mediaPart);
                    entry.pendingBytes += mediaPart.byteLength;
                }
                if (!entry.boundEnd && typeof this.addEventListener === 'function') {
                    entry.boundEnd = true;
                    this.addEventListener('updateend', () => {
                        try {
                            if (!entry.pendingChunks.length) return;
                            const after = snapshotBuffered(entry.sb.buffered);
                            const added = diffBuffered(entry.lastBefore || [], after);
                            const merged = concatU8(entry.pendingChunks);
                            let sSec = added?.start ?? null;
                            let eSec = added?.end ?? null;
                            if (sSec === null && entry.pendingBytes >= 24576) {
                                const cStart = entry.isMp4
                                    ? parseMp4TfdtSec(merged, entry.timescale)
                                    : (entry.isWebm ? parseWebmClusterStartSec(merged, entry.timecodeScale) : null);
                                if (cStart !== null) {
                                    sSec = cStart;
                                    eSec = +(cStart + 10).toFixed(3);
                                }
                            }
                            if (sSec !== null && eSec !== null && eSec - sSec >= 0.35 && entry.initSeg) {
                                const seg = {
                                    seq: ++segSeq,
                                    videoId: entry.videoId || getVideoId(win?.location?.href || ''),
                                    startSec: sSec,
                                    endSec: eSec,
                                    bytes: merged,
                                    initSeg: entry.initSeg,
                                    mimeType: entry.mimeType
                                };
                                entry.pendingChunks = [];
                                entry.pendingBytes = 0;
                                entry.lastBefore = after;
                                entry.segments.push(seg);
                                totalTapBytes += merged.byteLength;
                                while (totalTapBytes > MAX_TAP_BYTES && entries.some(e => e.segments.length)) {
                                    const ent = entries.find(e => e.segments.length);
                                    const dropped = ent?.segments.shift();
                                    if (dropped?.bytes) totalTapBytes -= dropped.bytes.byteLength;
                                }
                                const Ev = typeof win.CustomEvent === 'function' ? win.CustomEvent : CustomEvent;
                                win.dispatchEvent?.(new Ev('supratube-audio-segment', {
                                    detail: { videoId: seg.videoId, seq: seg.seq, startSec: seg.startSec, endSec: seg.endSec }
                                }));
                            }
                        } catch {}
                    }, { passive: true });
                }
            } catch {}
        }
        return origAppend.apply(this, arguments);
    };

    win.__supratubeAudioTap = {
        installed: true,
        getSegments(videoId, videoEl) {
            const targetVid = String(videoId || '');
            const out = [];
            for (let i = 0; i < entries.length; i++) {
                for (let j = 0; j < entries[i].segments.length; j++) {
                    const seg = entries[i].segments[j];
                    if (seg.initSeg && seg.bytes?.byteLength && (!targetVid || seg.videoId === targetVid)) {
                        out.push(seg);
                    }
                }
            }
            if (!out.length && targetVid && entries.length) {
                const vLen = Number(videoEl?.buffered?.length) || 0;
                for (let i = entries.length - 1; i >= 0; i--) {
                    if (!entries[i].segments.length) continue;
                    if (vLen > 0 || Date.now() - entries[i].lastAppendTs <= 15000) {
                        for (let j = 0; j < entries[i].segments.length; j++) {
                            const seg = entries[i].segments[j];
                            if (seg.initSeg && seg.bytes?.byteLength) out.push(seg);
                        }
                        if (out.length) break;
                    }
                }
            }
            return out.sort((a, b) => a.startSec - b.startSec);
        },
        clearVideo(videoId) {
            const targetVid = String(videoId || '');
            for (let i = 0; i < entries.length; i++) {
                entries[i].segments = entries[i].segments.filter(seg => {
                    if (!targetVid || seg.videoId === targetVid) {
                        totalTapBytes -= seg.bytes?.byteLength || 0;
                        return false;
                    }
                    return true;
                });
            }
        },
        getStats() {
            return { totalTapBytes, entryCount: entries.length };
        }
    };
    return win.__supratubeAudioTap;
}

async function decodeMediaSegmentTo16kPcm(seg, ctxHolder, win) {
    const OfflineCtx = win?.OfflineAudioContext;
    const Ctx = OfflineCtx || win?.AudioContext || win?.webkitAudioContext;
    if (typeof Ctx !== 'function') throw new Error('no AudioContext');
    if (!ctxHolder.ctx || ctxHolder.ctx.state === 'closed') {
        ctxHolder.ctx = Ctx === OfflineCtx
            ? new OfflineCtx(1, 16000, 16000)
            : new Ctx();
    }
    const initU8 = seg.initSeg instanceof Uint8Array ? seg.initSeg : new Uint8Array(seg.initSeg);
    const bodyU8 = seg.bytes instanceof Uint8Array ? seg.bytes : new Uint8Array(seg.bytes);
    const joined = new Uint8Array(initU8.byteLength + bodyU8.byteLength);
    joined.set(initU8, 0);
    joined.set(bodyU8, initU8.byteLength);
    const rawBuf = /webm/i.test(String(seg.mimeType || ''))
        ? normalizeWebmSegmentSize(joined).buffer
        : joined.buffer;

    const audioBuf = await new Promise((resolve, reject) => {
        try {
            const res = ctxHolder.ctx.decodeAudioData(rawBuf, resolve, reject);
            if (res && typeof res.then === 'function') res.then(resolve, reject);
        } catch (err) {
            reject(err);
        }
    });
    const nCh = Math.max(1, Number(audioBuf?.numberOfChannels) || 1);
    const rawLen = Number(audioBuf?.length) || 0;
    if (rawLen <= 0) return new Float32Array(0);
    let monoSrc = audioBuf.getChannelData(0);
    if (nCh > 1) {
        monoSrc = new Float32Array(rawLen);
        for (let c = 0; c < nCh; c++) {
            const ch = audioBuf.getChannelData(c);
            for (let i = 0; i < rawLen; i++) monoSrc[i] += ch[i] / nCh;
        }
    }
    return downsampleFloat32To16k(monoSrc, audioBuf.sampleRate || 16000);
}

function enqueueDecodedMseSubWindows(mono16k, nextSeg, prevTails, queue, focusSec = -1) {
    const durSec = mono16k.length / 16000;
    const decodedEndSec = +(nextSeg.startSec + durSec).toFixed(3);
    const segValidEndSec = Math.min(nextSeg.endSec > nextSeg.startSec ? nextSeg.endSec : decodedEndSec, decodedEndSec);

    const matchedTail = Array.isArray(prevTails)
        ? prevTails.find(t => t && Math.abs(nextSeg.startSec - t.endSec) <= 0.35 && t.pcm?.length)
        : (prevTails && Math.abs(nextSeg.startSec - prevTails.endSec) <= 0.35 ? prevTails : null);

    let fullPcm = mono16k;
    let fullStartSec = nextSeg.startSec;
    if (matchedTail?.pcm?.length) {
        const stitched = new Float32Array(matchedTail.pcm.length + mono16k.length);
        stitched.set(matchedTail.pcm, 0);
        stitched.set(mono16k, matchedTail.pcm.length);
        fullPcm = stitched;
        fullStartSec = Math.max(0, +(nextSeg.startSec - matchedTail.pcm.length / 16000).toFixed(3));
    }
    const nextTail = mono16k.length >= 3200
        ? { endSec: decodedEndSec, pcm: mono16k.slice(Math.max(0, mono16k.length - 19200)) }
        : null;
    if (nextTail && Array.isArray(prevTails)) {
        prevTails.push(nextTail);
        while (prevTails.length > 16) prevTails.shift();
    }

    const nearPlayhead = focusSec >= 0 && nextSeg.startSec <= focusSec + 15;
    const MAX_WIN_SEC = nearPlayhead ? 12.5 : 14;
    const OVERLAP_SEC = 1.0;

    const pushSubWindow = (vStart, vEnd, markEndOverride = null, fastFirst = false) => {
        if (vEnd - vStart < 0.15) return;
        const isLastWin = vEnd >= segValidEndSec - 0.05;
        const markEnd = markEndOverride != null
            ? markEndOverride
            : (isLastWin ? Math.max(nextSeg.endSec, vEnd) : vEnd);
        const wStart = Math.max(fullStartSec, +(vStart - OVERLAP_SEC).toFixed(3));
        const sOff = Math.max(0, Math.round((wStart - fullStartSec) * 16000));
        const eOff = Math.min(fullPcm.length, Math.round((vEnd - fullStartSec) * 16000));
        const slice = fullPcm.subarray(sOff, eOff);
        if (slice.length >= 256) {
            queue.push({
                seq: nextSeg.seq,
                segId: `${nextSeg.seq}:${vStart.toFixed(2)}`,
                startSec: +wStart.toFixed(3),
                endSec: +vEnd.toFixed(3),
                validStartSec: +vStart.toFixed(3),
                validEndSec: +markEnd.toFixed(3),
                ...(fastFirst ? { fastFirst: true } : {}),
                pcm16B64: pcm16ToBase64(float32ToPcm16(slice))
            });
        }
    };

    const sliceSequentialRange = (rangeStart, rangeEnd, isFinalEnd, tagFirstFast = false) => {
        let vCursor = rangeStart;
        let first = true;
        while (vCursor < rangeEnd - 0.15) {
            const vEnd = Math.min(rangeEnd, +(vCursor + MAX_WIN_SEC).toFixed(3));
            const markEnd = (isFinalEnd && vEnd >= rangeEnd - 0.05) ? Math.max(nextSeg.endSec, vEnd) : vEnd;
            pushSubWindow(vCursor, vEnd, markEnd, tagFirstFast && first);
            first = false;
            vCursor = vEnd;
        }
    };

    if (durSec > 12.5 && focusSec >= nextSeg.startSec + 4.5 && focusSec < segValidEndSec - 0.4) {
        const fastStart = Math.max(nextSeg.startSec, +(focusSec - 0.4).toFixed(3));
        sliceSequentialRange(fastStart, segValidEndSec, true, true);
        sliceSequentialRange(nextSeg.startSec, fastStart, false, false);
        return nextTail;
    }

    const wantFast = focusSec >= nextSeg.startSec && focusSec < segValidEndSec - 0.3;
    sliceSequentialRange(nextSeg.startSec, segValidEndSec, true, wantFast);
    return nextTail;
}

function buildDirectWindowJob(seg) {
    return {
        seq: seg.seq,
        segId: `${seg.seq}:${Number(seg.validStartSec ?? seg.startSec).toFixed(2)}`,
        startSec: Number(seg.wStartSec ?? seg.startSec) || 0,
        endSec: Number(seg.endSec) || 0,
        validStartSec: Number(seg.validStartSec ?? seg.startSec) || 0,
        validEndSec: Number(seg.validEndSec ?? seg.endSec) || 0,
        pcm16B64: pcm16ToBase64(seg.pcm16Slice)
    };
}

function stripRangeParams(rawUrl) {
    try {
        const u = new URL(String(rawUrl || ''));
        u.searchParams.delete('range');
        u.searchParams.delete('rn');
        u.searchParams.delete('rbuf');
        return u.toString();
    } catch {
        return String(rawUrl || '');
    }
}

function isValidAudioContainerBytes(u8) {
    if (!u8 || u8.length < 12) return false;
    if (u8[0] === 0x1a && u8[1] === 0x45 && u8[2] === 0xdf && u8[3] === 0xa3) return true;
    const tag = String.fromCharCode(u8[4], u8[5], u8[6], u8[7]);
    return tag === 'ftyp' || tag === 'styp' || tag === 'moov' || tag === 'sidx';
}

async function materializeSegmentTo16kPcm(seg, ctxHolder, win, requestFn = gmRequest) {
    if (seg?.isTorrentFragment) {
        const fragBytes = await fetchTorrentRangeBytes(seg.url, seg.byteStart, seg.byteEnd, win, requestFn);
        if (!fragBytes || fragBytes.byteLength < 32) {
            throw new Error('Fragmento de audio torrent vacío');
        }
        return decodeMediaSegmentTo16kPcm({
            initSeg: seg.initSeg,
            bytes: fragBytes,
            mimeType: seg.mimeType
        }, ctxHolder, win);
    }
    return decodeMediaSegmentTo16kPcm(seg, ctxHolder, win);
}

async function resolveVisitorData(player, win, requestFn = gmRequest) {
    const direct =
        win?.ytcfg?.get?.('VISITOR_DATA') ||
        win?.ytcfg?.get?.('INNERTUBE_CONTEXT')?.client?.visitorData ||
        player?.getPlayerResponse?.()?.responseContext?.visitorData ||
        win?.ytInitialPlayerResponse?.responseContext?.visitorData ||
        '';
    if (direct && typeof direct === 'string') return direct;
    try {
        const origin = win?.location?.origin || 'https://www.youtube.com';
        if (typeof win?.fetch === 'function') {
            const resp = await Promise.race([
                win.fetch(`${origin}/sw.js_data`, { credentials: 'include' }),
                new Promise(resolve => {
                    const tid = setTimeout(() => resolve(null), 1200);
                    if (typeof tid?.unref === 'function') tid.unref();
                })
            ]);
            if (resp?.ok) {
                const txt = await resp.text();
                const m = txt.match(/["'](Cg[A-Za-z0-9_-]{10,})["']/);
                if (m?.[1]) return m[1];
            }
        }
    } catch {}
    return '';
}

async function fetchTorrentRangeBytes(url, byteStart, byteEnd, win, requestFn = gmRequest) {
    const clean = stripRangeParams(url);
    const hasRange = byteStart != null && byteEnd != null && byteEnd >= byteStart;
    const rangeUrl = hasRange ? `${clean}${clean.includes('?') ? '&' : '?'}range=${byteStart}-${byteEnd}` : clean;
    const canBridgeProxy = typeof requestFn === 'function' && (typeof GM_xmlhttpRequest === 'function' || requestFn !== gmRequest);

    for (let attempt = 0; attempt < 2; attempt++) {
        if (typeof win?.fetch === 'function') {
            let ac = null;
            let timer = null;
            try {
                if (typeof win.AbortController === 'function') {
                    ac = new win.AbortController();
                    timer = setTimeout(() => {
                        try { ac.abort(); } catch {}
                    }, 15000);
                    if (typeof timer?.unref === 'function') timer.unref();
                } else if (typeof AbortController === 'function') {
                    ac = new AbortController();
                    timer = setTimeout(() => {
                        try { ac.abort(); } catch {}
                    }, 15000);
                    if (typeof timer?.unref === 'function') timer.unref();
                }
                const resp = await win.fetch(rangeUrl, ac ? { credentials: 'omit', signal: ac.signal } : { credentials: 'omit' });
                if (resp?.ok) {
                    const ab = await resp.arrayBuffer();
                    const u8 = new Uint8Array(ab);
                    if (u8.byteLength > 0) return u8;
                }
            } catch {}
            finally {
                clearTimeout(timer);
            }
        }
        if (canBridgeProxy) {
            try {
                const res = await requestFn(rangeUrl, { method: 'GET', responseType: 'base64', anonymous: true, timeout: 15000 });
                if (res?.status >= 200 && res?.status < 300) {
                    if (res.base64) {
                        const u8 = decodeBase64ToBytes(res.base64);
                        if (u8.byteLength > 0) return u8;
                    }
                    if (res.buffer instanceof ArrayBuffer && res.buffer.byteLength > 0) {
                        return new Uint8Array(res.buffer);
                    }
                }
            } catch {}
        }
    }
    throw new Error('No se pudo descargar fragmento de audio');
}

async function fetchPlayerAdaptiveFormatsForClient({ videoId, clientCfg, apiKey, visitorData, origin, win, requestFn, canBridgeProxy }) {
    const keyPart = apiKey ? `&key=${encodeURIComponent(apiKey)}` : '';
    const endpoint = `${origin}/youtubei/v1/player?prettyPrint=false${keyPart}`;
    const headers = {
        'Content-Type': 'application/json',
        'X-YouTube-Client-Name': String(clientCfg.id),
        'X-YouTube-Client-Version': String(clientCfg.context.clientVersion)
    };
    if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;
    const body = JSON.stringify({
        context: {
            client: {
                ...clientCfg.context,
                ...(visitorData ? { visitorData } : {})
            }
        },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true
    });

    let data = null;
    if (typeof win?.fetch === 'function') {
        let ac = null;
        let timer = null;
        try {
            const AbortCtor = typeof win.AbortController === 'function'
                ? win.AbortController
                : (typeof AbortController === 'function' ? AbortController : null);
            if (AbortCtor) {
                ac = new AbortCtor();
                timer = setTimeout(() => {
                    try { ac.abort(); } catch {}
                }, 4500);
                if (typeof timer?.unref === 'function') timer.unref();
            }
            const resp = await win.fetch(endpoint, ac
                ? { method: 'POST', credentials: 'omit', headers, body, signal: ac.signal }
                : { method: 'POST', credentials: 'omit', headers, body });
            if (resp?.ok) data = JSON.parse(await resp.text());
        } catch {}
        finally {
            clearTimeout(timer);
        }
    }
    if (!data && canBridgeProxy) {
        try {
            const res = await requestFn(endpoint, { method: 'POST', headers, body, anonymous: true, timeout: 7000 });
            if (res?.status === 200 && res.text) data = JSON.parse(res.text);
        } catch {}
    }
    return data;
}

/** Resolve and cache a BitTorrent-style MP4 sidx fragment manifest (via VISIONOS Innertube) before video playback starts. */
async function resolveTorrentAudioManifest({
    videoId,
    player,
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    requestFn = gmRequest
} = {}) {
    const canBridgeProxy = typeof requestFn === 'function' && (typeof GM_xmlhttpRequest === 'function' || requestFn !== gmRequest);
    const hasNetwork = typeof win?.fetch === 'function' || canBridgeProxy;
    if (!videoId || !hasNetwork) return null;

    const ctrl = getFallbackCtrl(win);
    if (!ctrl.torrentManifestCache) ctrl.torrentManifestCache = new Map();
    if (!ctrl.torrentManifestInflight) ctrl.torrentManifestInflight = new Map();

    const prefAudio = readPreferredAiAudioLang(doc);
    const activeAudio = prefAudio && prefAudio !== 'auto'
        ? prefAudio
        : detectVideoAudioLang({
            activeAudioTrack: player?.getAudioTrack?.(),
            availableAudioTracks: player?.getAvailableAudioTracks?.(),
            playerResponse: player?.getPlayerResponse?.()
        });
    const cacheKey = `${videoId}:${activeAudio || 'default'}`;

    const cached = ctrl.torrentManifestCache.get(cacheKey);
    if (cached && (Date.now() - cached.createdAt < 10 * 60 * 1000)) {
        return cached;
    }
    if (ctrl.torrentManifestInflight.has(cacheKey)) {
        return ctrl.torrentManifestInflight.get(cacheKey);
    }

    const work = (async () => {
        const tryBuildManifestFromFormats = async (adaptiveFormats, prDurSec, clientTag) => {
            const fmt = selectBestDirectAudioFormat(adaptiveFormats, activeAudio);
            if (!fmt?.url) return null;
            const cleanUrl = stripRangeParams(fmt.url);
            const contentLength = Number(fmt.contentLength) || Number(cleanUrl.match(/[?&]clen=(\d+)/)?.[1]) || 0;
            const durSec = Number(fmt.approxDurationMs)
                ? Number(fmt.approxDurationMs) / 1000
                : (Number(prDurSec) || 0);

            const hasSidxBounds = /audio\/mp4/i.test(String(fmt.mimeType || '')) &&
                fmt.initRange?.end != null &&
                fmt.indexRange?.start != null &&
                fmt.indexRange?.end != null;
            if (hasSidxBounds) {
                const initEnd = Number(fmt.initRange.end);
                const idxStart = Number(fmt.indexRange.start);
                const idxEnd = Number(fmt.indexRange.end);
                if (idxEnd > idxStart && initEnd >= 24) {
                    try {
                        const hdrU8 = await fetchTorrentRangeBytes(cleanUrl, 0, Math.max(initEnd, idxEnd), win, requestFn);
                        if (hdrU8.byteLength >= Math.max(initEnd, idxEnd) + 1) {
                            const initSeg = hdrU8.slice(0, initEnd + 1);
                            const sidx = parseMp4SidxFragments(hdrU8.subarray(idxStart), idxStart);
                            if (isValidAudioContainerBytes(initSeg) && sidx?.fragments?.length) {
                                const fragments = sidx.fragments.map((f, i) => ({
                                    seq: 100000 + i + 1,
                                    index: i,
                                    videoId,
                                    isTorrentFragment: true,
                                    url: cleanUrl,
                                    initSeg,
                                    mimeType: String(fmt.mimeType || 'audio/mp4'),
                                    startSec: f.startSec,
                                    endSec: f.endSec,
                                    byteStart: f.byteStart,
                                    byteEnd: f.byteEnd
                                }));
                                const lastFrag = fragments[fragments.length - 1];
                                if (
                                    clientTag !== 'VISIONOS' &&
                                    clientTag !== 'PLAYER_RESPONSE' &&
                                    lastFrag?.byteEnd > 262143
                                ) {
                                    // ANDROID/IOS require GVS PO Token above 256 KB unless a tiny late-byte probe succeeds.
                                    await fetchTorrentRangeBytes(
                                        cleanUrl,
                                        lastFrag.byteStart,
                                        Math.min(lastFrag.byteStart + 63, lastFrag.byteEnd),
                                        win,
                                        requestFn
                                    );
                                }
                                const lastEnd = lastFrag?.endSec || 0;
                                return {
                                    videoId,
                                    mode: 'sidx',
                                    client: clientTag,
                                    url: cleanUrl,
                                    mimeType: String(fmt.mimeType || 'audio/mp4'),
                                    itag: fmt.itag,
                                    contentLength,
                                    durationSec: Math.max(durSec, lastEnd),
                                    initSeg,
                                    fragments,
                                    createdAt: Date.now()
                                };
                            }
                        }
                    } catch {}
                }
            }

            if (contentLength > 0 && contentLength <= MAX_DIRECT_AUDIO_BYTES && (!durSec || durSec <= 360) && clientTag === 'VISIONOS') {
                return {
                    videoId,
                    mode: 'direct',
                    client: clientTag,
                    url: cleanUrl,
                    mimeType: String(fmt.mimeType || 'audio/mp4'),
                    itag: fmt.itag,
                    contentLength,
                    durationSec: durSec,
                    createdAt: Date.now()
                };
            }
            return null;
        };

        // Layer 1: Check existing playerResponse direct formats
        const prSources = [player?.getPlayerResponse?.(), win?.ytInitialPlayerResponse];
        for (let i = 0; i < prSources.length; i++) {
            const pr = prSources[i];
            if (!pr || (pr.videoDetails?.videoId && pr.videoDetails.videoId !== videoId)) continue;
            const res = await tryBuildManifestFromFormats(pr.streamingData?.adaptiveFormats, pr.videoDetails?.lengthSeconds, 'PLAYER_RESPONSE');
            if (res?.mode === 'sidx') {
                setBoundedCache(ctrl.torrentManifestCache, cacheKey, res, 10);
                return res;
            }
        }

        // Layer 2: VISIONOS Innertube (no PO Token required, CORS-friendly, full MP4 sidx fragments) + fallbacks
        const cfg = win?.ytcfg;
        const apiKey = cfg?.get?.('INNERTUBE_API_KEY') || '';
        const visitorData = await resolveVisitorData(player, win, requestFn);
        const origin = win?.location?.origin || 'https://www.youtube.com';

        const torrentClients = [
            {
                id: '101',
                tag: 'VISIONOS',
                context: {
                    clientName: 'VISIONOS',
                    clientVersion: '1.02',
                    deviceMake: 'Apple',
                    deviceModel: 'RealityDevice17,1',
                    hl: 'es',
                    osName: 'visionOS',
                    osVersion: '26.5.23O471'
                }
            },
            {
                id: '3',
                tag: 'ANDROID',
                context: {
                    clientName: 'ANDROID',
                    clientVersion: '20.10.38',
                    androidSdkVersion: 34,
                    osName: 'Android',
                    osVersion: '14',
                    hl: 'es',
                    gl: 'ES'
                }
            },
            {
                id: '5',
                tag: 'IOS',
                context: {
                    clientName: 'IOS',
                    clientVersion: '20.10.4',
                    deviceMake: 'Apple',
                    deviceModel: 'iPhone16,2',
                    osName: 'iPhone',
                    osVersion: '17.5.1.21F90',
                    hl: 'es',
                    gl: 'ES'
                }
            }
        ];

        for (let i = 0; i < torrentClients.length; i++) {
            const cli = torrentClients[i];
            const data = await fetchPlayerAdaptiveFormatsForClient({
                videoId,
                clientCfg: cli,
                apiKey,
                visitorData,
                origin,
                win,
                requestFn,
                canBridgeProxy
            });
            const res = await tryBuildManifestFromFormats(data?.streamingData?.adaptiveFormats, data?.videoDetails?.lengthSeconds, cli.tag);
            if (res?.mode === 'sidx') {
                setBoundedCache(ctrl.torrentManifestCache, cacheKey, res, 10);
                return res;
            }
            if (res?.mode === 'direct') {
                const pcmRes = await fetchDirectAudioPcm16FromUrl(res, { videoId, win, requestFn });
                if (pcmRes?.pcm16?.length >= 256) {
                    const windows = buildChunkedWindowsFromPcm16(pcmRes.pcm16, pcmRes.durationSec || res.durationSec);
                    if (windows.length) {
                        const wrapped = { ...res, mode: 'pcm16', durationSec: pcmRes.durationSec || res.durationSec, windows };
                        setBoundedCache(ctrl.torrentManifestCache, cacheKey, wrapped, 10);
                        return wrapped;
                    }
                }
            }
        }
        return null;
    })().finally(() => {
        ctrl.torrentManifestInflight.delete(cacheKey);
    });

    ctrl.torrentManifestInflight.set(cacheKey, work);
    return work;
}

/** Fire-and-forget pre-warming of the lightweight 3 KB sidx torrent fragment index when opening a video. */
function prefetchTorrentAudioIndex({ videoId, player, doc, win, requestFn = gmRequest } = {}) {
    if (!videoId || typeof win?.fetch !== 'function') return null;
    return resolveTorrentAudioManifest({ videoId, player, doc, win, requestFn }).catch(() => null);
}

async function fetchDirectAudioPcm16FromUrl(info, { videoId, win, requestFn = gmRequest, onProgress = null } = {}) {
    const ctrl = getFallbackCtrl(win);
    if (ctrl.directAudioCache?.videoId === videoId && ctrl.directAudioCache.pcm16?.length >= 256) {
        return { pcm16: ctrl.directAudioCache.pcm16, durationSec: ctrl.directAudioCache.durationSec };
    }
    const OfflineCtx = win?.OfflineAudioContext;
    const Ctx = OfflineCtx || win?.AudioContext || win?.webkitAudioContext;
    if (typeof Ctx !== 'function' || !info?.url) return null;

    try {
        let fullBytes = null;
        if (info.contentLength > 0) {
            const tasks = [];
            for (let s = 0; s < info.contentLength; s += DIRECT_RANGE_BYTES) {
                const e = Math.min(info.contentLength - 1, s + DIRECT_RANGE_BYTES - 1);
                tasks.push({ index: tasks.length, start: s, end: e });
            }
            const parts = new Array(tasks.length);
            let doneCount = 0;
            let cursor = 0;
            const runWorker = async () => {
                while (cursor < tasks.length) {
                    const t = tasks[cursor++];
                    parts[t.index] = await fetchTorrentRangeBytes(info.url, t.start, t.end, win, requestFn);
                    doneCount++;
                    onProgress?.({ phase: 'downloading', pct: Math.min(99, Math.round((doneCount / tasks.length) * 100)) });
                }
            };
            await Promise.all(Array.from({ length: Math.min(4, tasks.length) }, runWorker));
            let totalLen = 0;
            for (let i = 0; i < parts.length; i++) totalLen += parts[i].byteLength;
            fullBytes = new Uint8Array(totalLen);
            let off = 0;
            for (let i = 0; i < parts.length; i++) {
                fullBytes.set(parts[i], off);
                off += parts[i].byteLength;
            }
        } else {
            fullBytes = await fetchTorrentRangeBytes(info.url, null, null, win, requestFn);
        }

        if (!isValidAudioContainerBytes(fullBytes)) return null;
        const ctx = Ctx === OfflineCtx ? new OfflineCtx(1, 16000, 16000) : new Ctx();
        let audioBuf;
        try {
            const ab = fullBytes.slice().buffer;
            audioBuf = await new Promise((resolve, reject) => {
                const res = ctx.decodeAudioData(ab, resolve, reject);
                if (res && typeof res.then === 'function') res.then(resolve, reject);
            });
        } finally {
            try { ctx.close?.(); } catch {}
        }
        const nCh = Math.max(1, Number(audioBuf?.numberOfChannels) || 1);
        const rawLen = Number(audioBuf?.length) || 0;
        if (rawLen <= 0) return null;
        let monoSrc = audioBuf.getChannelData(0);
        if (nCh > 1) {
            monoSrc = new Float32Array(rawLen);
            for (let c = 0; c < nCh; c++) {
                const ch = audioBuf.getChannelData(c);
                for (let i = 0; i < rawLen; i++) monoSrc[i] += ch[i] / nCh;
            }
        }
        const mono16k = downsampleFloat32To16k(monoSrc, audioBuf.sampleRate || 16000);
        const pcm16 = float32ToPcm16(mono16k);
        const durationSec = Math.max(Number(info.durationSec) || 0, +(pcm16.length / 16000).toFixed(3));
        ctrl.directAudioCache = { videoId, pcm16, durationSec };
        return { pcm16, durationSec };
    } catch {
        return null;
    }
}

function startAiPretranscribeFallback({
    player,
    video,
    videoId,
    userLang = 'es',
    nativeLang = '',
    asrEngine = '',
    aiAudioLang = '',
    srtKey,
    manualForce = true,
    silentBackground = false,
    changeNotice = '',
    doc,
    win,
    requestFn = gmRequest
}) {
    const ctrl = getFallbackCtrl(win);
    if (silentBackground) {
        if (typeof ctrl.stopBgPretranscribe === 'function') {
            try { ctrl.stopBgPretranscribe({ keepWhisper: false }); } catch {}
            ctrl.stopBgPretranscribe = null;
        }
    } else {
        if (typeof ctrl.stopBgPretranscribe === 'function') {
            try { ctrl.stopBgPretranscribe({ keepWhisper: ctrl.bgPreVid === videoId && ctrl.bgPreKey === srtKey }); } catch {}
            ctrl.stopBgPretranscribe = null;
        }
        if (typeof ctrl.stopWhisper === 'function') {
            try { ctrl.stopWhisper(); } catch {}
            ctrl.stopWhisper = null;
        }
        if (typeof ctrl.stopLoop === 'function') {
            try { ctrl.stopLoop(); } catch {}
            ctrl.stopLoop = null;
        }
        if (typeof ctrl.stopInPageStt === 'function') {
            try { ctrl.stopInPageStt(); } catch {}
            ctrl.stopInPageStt = null;
        }
        if (typeof ctrl.stopPretranscribe === 'function') {
            try { ctrl.stopPretranscribe(); } catch {}
            ctrl.stopPretranscribe = null;
        }
    }

    const wantBase = normalizeBaseLang(userLang) || 'es';
    const effectiveTargetLang = manualForce ? `-${wantBase}` : wantBase;
    const prefAudioLang = (aiAudioLang || readPreferredAiAudioLang(doc) || 'auto');
    const spokenLang = inferVideoSpokenLang(player, doc, win, '', prefAudioLang);
    const effectiveNative = nativeLang || wantBase;
    const engine = resolveAsrEngineChoice(asrEngine || readPreferredAsrEngine(doc, effectiveNative), effectiveNative);
    const tap = win.__supratubeAudioTap;

    let track = ctrl.aiSrtByVid.get(srtKey);
    if (!track) {
        track = { cues: [], doneRanges: [] };
        setBoundedCache(ctrl.aiSrtByVid, srtKey, track, 10);
    }

    if (silentBackground) {
        ctrl.bgPreVid = videoId;
        ctrl.bgPreKey = srtKey;
    } else {
        ctrl.activeVid = videoId;
        ctrl.whisperVid = videoId;
        ctrl.whisperManualForce = Boolean(manualForce);
        ctrl.manualOverlayActive = true;
        ctrl.forceOverlay = true;
        ctrl.hasReceivedWhisperCaption = track.cues.length > 0;
        ctrl.lastWhisperPct = track.cues.length > 0 ? 100 : 0;

        video?.setAttribute?.('data-supratube-whisper-target', videoId);
        deactivateNativeCcButtonVisual(player, doc, win);
        syncAiSubtitleButtonState(doc, win);
    }

    let effectiveDurationSec = resolveVideoDurationSec(player, video, win, videoId);
    const workerCount = silentBackground ? 1 : 2;
    const cornerLangLabel = formatAiCornerLangLabel(wantBase);
    let stopped = false;
    let bridgeReady = false;
    let modelReady = track.cues.length > 0;
    let torrentSegments = null;
    let provisionalCues = [];
    let provisionalRawSource = null;

    const activeAudioForManifest = prefAudioLang && prefAudioLang !== 'auto'
        ? prefAudioLang
        : detectVideoAudioLang({
            activeAudioTrack: player?.getAudioTrack?.(),
            availableAudioTracks: player?.getAvailableAudioTracks?.(),
            playerResponse: player?.getPlayerResponse?.()
        });
    if (ctrl.torrentManifestCache?.size) {
        let cachedManifest = ctrl.torrentManifestCache.get(`${videoId}:${activeAudioForManifest || 'default'}`);
        if (!cachedManifest) {
            for (const [k, v] of ctrl.torrentManifestCache.entries()) {
                if (k.startsWith(`${videoId}:`)) {
                    cachedManifest = v;
                    break;
                }
            }
        }
        if (cachedManifest && (Date.now() - cachedManifest.createdAt < 10 * 60 * 1000)) {
            const cachedList = cachedManifest.mode === 'sidx' && cachedManifest.fragments?.length
                ? cachedManifest.fragments
                : (cachedManifest.mode === 'pcm16' && cachedManifest.windows?.length ? cachedManifest.windows : null);
            if (cachedList) {
                torrentSegments = cachedList;
                effectiveDurationSec = Math.max(effectiveDurationSec, Number(cachedManifest.durationSec) || 0);
            }
        }
    }

    const canTorrentDecode = Boolean(
        !torrentSegments &&
        (typeof win?.fetch === 'function' || typeof GM_xmlhttpRequest === 'function' || requestFn !== gmRequest) &&
        (typeof win?.AudioContext === 'function' || typeof win?.webkitAudioContext === 'function' || typeof win?.OfflineAudioContext === 'function')
    );
    let torrentPending = canTorrentDecode;
    const pumpingByWorker = Array.from({ length: workerCount }, () => false);
    const inflightByWorker = Array.from({ length: workerCount }, () => null);
    const pendingSubWindowsByWorker = Array.from({ length: workerCount }, () => []);
    const inflightSegSeqs = new Set();
    const sharedDecodedTails = [];
    let decodeFailCount = 0;
    let cornerConfigShown = false;
    const decodeCtxHolder = { ctx: null };
    let ackTimer = null;
    let mseEmptyTimer = null;
    let provisionalFallbackTimer = null;
    let loadingCapTimer = null;
    let noCaptionWatchdog = null;
    let torrentTimeoutTimer = null;
    let segRejectRecoveryCount = 0;

    const isStillRunningSession = () => {
        if (stopped) return false;
        if (silentBackground) {
            return ctrl.bgPreVid === videoId && !ctrl.whisperVid && !ctrl.iaDownloadInFlightVid;
        }
        return ctrl.whisperVid === videoId && ctrl.activeVid === videoId;
    };

    const showCorner = (subLine, autoFadeMs = 4200) => {
        if (silentBackground || !isStillRunningSession()) return;
        showAiCornerBanner(player, doc, win, { langLabel: cornerLangLabel, subLine, autoFadeMs });
    };

    const partialRanges = new Map();
    let cueTimelineVer = 0;
    let cachedMergedVer = -1;
    let cachedMergedCues = [];

    const isTimeCovered = sec => {
        for (let i = 0; i < track.doneRanges.length; i++) {
            if (track.doneRanges[i].start <= sec && track.doneRanges[i].end >= sec) return true;
        }
        for (const rng of partialRanges.values()) {
            if (rng.start <= sec && rng.end >= sec) return true;
        }
        return Boolean(findActiveChunkText(track.cues, sec));
    };

    const getEffectiveCues = () => {
        const t = Number(video?.currentTime) || 0;
        if (
            provisionalRawSource &&
            !provisionalRawSource.inflight &&
            !isTimeCovered(t) &&
            t >= provisionalRawSource.coveredUntilSec - 15
        ) {
            void translateProvisionalWindowNear(t);
        }
        if (!provisionalCues.length) return track.cues;
        if (cachedMergedVer !== cueTimelineVer) {
            cachedMergedVer = cueTimelineVer;
            if (!track.cues.length && !track.doneRanges.length && !partialRanges.size) {
                cachedMergedCues = provisionalCues;
            } else {
                const coveredRanges = [...track.doneRanges, ...partialRanges.values()];
                const remainingProv = [];
                for (let i = 0; i < provisionalCues.length; i++) {
                    const pc = provisionalCues[i];
                    let overlapsAi = false;
                    for (let r = 0; r < coveredRanges.length; r++) {
                        const rng = coveredRanges[r];
                        if (pc.end > rng.start - 0.15 && pc.start < rng.end + 0.15) {
                            overlapsAi = true;
                            break;
                        }
                    }
                    if (!overlapsAi) remainingProv.push(pc);
                }
                cachedMergedCues = remainingProv.length
                    ? [...track.cues, ...remainingProv].sort((a, b) => a.start - b.start || a.end - b.end)
                    : track.cues;
            }
        }
        return cachedMergedCues;
    };

    const hasVisibleOverlayText = () => {
        const boxEl = player?.querySelector?.(`#${FALLBACK_BOX_ID}`) || doc?.getElementById?.(FALLBACK_BOX_ID);
        if (!boxEl || boxEl.style?.display === 'none') return false;
        const segEl = boxEl.children?.[0];
        const raw = boxEl.textContent || segEl?.textContent || segEl?.children?.[0]?.textContent || '';
        return Boolean(String(raw).trim());
    };

    const clearNoCaptionWatchdog = () => {
        clearTimeout(noCaptionWatchdog);
        noCaptionWatchdog = null;
    };

    const armNoCaptionWatchdog = () => {
        if (silentBackground || noCaptionWatchdog || stopped || !modelReady || video?.paused) return;
        if (track.cues.length > 0 || provisionalCues.length > 0 || hasVisibleOverlayText()) return;
        noCaptionWatchdog = setTimeout(() => {
            noCaptionWatchdog = null;
            if (!isStillRunningSession() || video?.paused) return;
            if (track.cues.length > 0 || provisionalCues.length > 0 || hasVisibleOverlayText()) return;
            fallbackToLiveStreaming();
        }, 5500);
        if (typeof noCaptionWatchdog?.unref === 'function') noCaptionWatchdog.unref();
    };

    const markSubtitlesVisiblyActive = () => {
        clearNoCaptionWatchdog();
        if (silentBackground || cornerConfigShown || !isStillRunningSession()) return;
        clearTimeout(loadingCapTimer);
        loadingCapTimer = null;
        cornerConfigShown = true;
        showCorner(
            video?.paused ? 'Subtítulos IA listos (reproduce el video)' : 'Haz clic en ⚙ para acceder a la configuración.',
            video?.paused ? 5000 : 4000
        );
    };

    if (!silentBackground) {
        startFallbackSyncLoop({
            player,
            video,
            videoId,
            doc,
            win,
            getChunks: getEffectiveCues,
            onCaptionVisible: () => markSubtitlesVisiblyActive()
        });
        ctrl.tickFallbackLoop?.();

        const noticeText = String(changeNotice || '').trim();
        const curSecInit = Number(video?.currentTime) || 0;
        if (noticeText) {
            clearTimeout(loadingCapTimer);
            loadingCapTimer = null;
            cornerConfigShown = true;
            showCorner(noticeText, 4500);
        } else if (cornerConfigShown || isTimeCovered(curSecInit) || hasVisibleOverlayText()) {
            markSubtitlesVisiblyActive();
        } else {
            showCorner(`Cargando ${formatAsrEngineLabel(engine)}...`, 0);
            loadingCapTimer = setTimeout(() => {
                loadingCapTimer = null;
                if (!isStillRunningSession() || cornerConfigShown) return;
                if (modelReady || track.cues.length > 0 || provisionalCues.length > 0 || hasVisibleOverlayText()) {
                    cornerConfigShown = true;
                    showCorner('Haz clic en ⚙ para acceder a la configuración.', 3800);
                } else if (!video?.paused) {
                    fallbackToLiveStreaming();
                }
            }, 12000);
            if (typeof loadingCapTimer?.unref === 'function') loadingCapTimer.unref();
        }
    }

    const cleanupLocalOnly = () => {
        if (stopped) return;
        stopped = true;
        clearTimeout(ackTimer);
        clearTimeout(mseEmptyTimer);
        clearTimeout(provisionalFallbackTimer);
        clearTimeout(loadingCapTimer);
        clearTimeout(noCaptionWatchdog);
        clearTimeout(torrentTimeoutTimer);
        ackTimer = null;
        mseEmptyTimer = null;
        provisionalFallbackTimer = null;
        loadingCapTimer = null;
        noCaptionWatchdog = null;
        torrentTimeoutTimer = null;
        win?.removeEventListener?.('supratube-whisper-evt', onEvt);
        win?.removeEventListener?.('supratube-audio-segment', onAudioSeg);
        video?.removeEventListener?.('seeked', onSeek);
        video?.removeEventListener?.('play', onPlay);
        if (decodeCtxHolder.ctx && typeof decodeCtxHolder.ctx.close === 'function') {
            try { decodeCtxHolder.ctx.close(); } catch {}
            decodeCtxHolder.ctx = null;
        }
    };

    const fallbackToLiveStreaming = () => {
        if (stopped) return;
        if (silentBackground) {
            cleanupLocalOnly();
            if (ctrl.bgPreVid === videoId) {
                ctrl.bgPreVid = null;
                ctrl.bgPreKey = null;
                ctrl.stopBgPretranscribe = null;
            }
            return;
        }
        cleanupLocalOnly();
        if (ctrl.stopPretranscribe) ctrl.stopPretranscribe = null;
        if (typeof ctrl.stopLoop === 'function') {
            try { ctrl.stopLoop(); } catch {}
            ctrl.stopLoop = null;
        }
        ctrl.whisperVid = null;
        ctrl.manualOverlayActive = false;
        startWhisperLiveFallback({
            player,
            video,
            videoId,
            userLang: wantBase,
            asrEngine: engine,
            aiAudioLang: prefAudioLang,
            doc,
            win,
            requestFn,
            manualForce: Boolean(manualForce),
            forceInit: true,
            initialMessage: video?.paused
                ? 'Subtítulos IA listos (reproduce el video)'
                : (modelReady ? 'Haz clic en ⚙ para acceder a la configuración.' : `Cargando ${formatAsrEngineLabel(engine)}...`)
        });
        syncAiSubtitleButtonState(doc, win);
    };

    const dispatchJob = (workerIndex, winJob) => {
        if (!silentBackground && winJob) {
            const curSecNow = Number(video?.currentTime) || 0;
            if (workerIndex === 0 && !winJob.fastFirst && !isTimeCovered(curSecNow)) {
                winJob.fastFirst = true;
            }
            if (Number(winJob.validStartSec ?? winJob.startSec ?? 0) <= curSecNow + 25) {
                winJob.streamPartials = true;
            }
        }
        inflightByWorker[workerIndex] = winJob;
        dispatchWhisperCmd(win, { action: 'transcribe_segment', videoId, workerIndex, ...winJob });
    };

    const pumpWorker = async (workerIndex = 0) => {
        if (!bridgeReady || pumpingByWorker[workerIndex] || inflightByWorker[workerIndex]) return;
        if (!isStillRunningSession()) return;

        const queue = pendingSubWindowsByWorker[workerIndex];
        if (queue.length > 0) {
            dispatchJob(workerIndex, queue.shift());
            return;
        }

        const segs = torrentSegments || tap?.getSegments?.(videoId, video) || [];
        const curSec = Number(video?.currentTime) || 0;
        let part = partitionSegmentsForParallelWorkers(segs, track.doneRanges, curSec, inflightSegSeqs, {
            workerCount
        });
        let nextSeg = part.workerNexts[workerIndex] || part.workerNexts[0];
        if (!nextSeg && torrentSegments?.length && curSec > 0) {
            part = partitionSegmentsForParallelWorkers(segs, track.doneRanges, curSec, inflightSegSeqs, {
                workerCount,
                includePast: true
            });
            nextSeg = part.workerNexts[workerIndex] || part.workerNexts[0];
        }
        if (!nextSeg) return;

        if (nextSeg.isDirectPcm) {
            if (!nextSeg.pcm16Slice || nextSeg.pcm16Slice.length < 256) {
                track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
                void pumpWorker(workerIndex);
                return;
            }
            if (nextSeg.seq != null) inflightSegSeqs.add(nextSeg.seq);
            const directJob = buildDirectWindowJob(nextSeg);
            if (!silentBackground && workerIndex === 0 && !isTimeCovered(curSec)) {
                directJob.fastFirst = true;
            }
            dispatchJob(workerIndex, directJob);
            return;
        }

        pumpingByWorker[workerIndex] = true;
        if (nextSeg.seq != null) inflightSegSeqs.add(nextSeg.seq);
        try {
            const mono16k = await materializeSegmentTo16kPcm(nextSeg, decodeCtxHolder, win, requestFn);
            if (!isStillRunningSession()) return;
            decodeFailCount = 0;

            const durSec = mono16k.length / 16000;
            if (mono16k.length < 256 || durSec <= 0.05) {
                track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
                if (nextSeg.seq != null) inflightSegSeqs.delete(nextSeg.seq);
                return;
            }
            const focusSec = (!silentBackground && workerIndex === 0) ? (Number(video?.currentTime) || 0) : -1;
            enqueueDecodedMseSubWindows(mono16k, nextSeg, sharedDecodedTails, queue, focusSec);
            if (!queue.length && nextSeg.seq != null) {
                track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
                inflightSegSeqs.delete(nextSeg.seq);
            }
        } catch {
            decodeFailCount++;
            track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
            if (nextSeg.seq != null) inflightSegSeqs.delete(nextSeg.seq);
            if (decodeFailCount >= 2 && !track.cues.length) {
                torrentSegments = null;
                fallbackToLiveStreaming();
                return;
            }
        } finally {
            pumpingByWorker[workerIndex] = false;
        }

        if (isStillRunningSession() && queue.length > 0 && !inflightByWorker[workerIndex]) {
            dispatchJob(workerIndex, queue.shift());
        } else if (isStillRunningSession() && !inflightByWorker[workerIndex]) {
            void pumpWorker(workerIndex);
        }
    };

    const pumpAllWorkers = () => {
        for (let wIdx = 0; wIdx < workerCount; wIdx++) {
            void pumpWorker(wIdx);
        }
    };

    const translateProvisionalWindowNear = async centerSec => {
        const src = provisionalRawSource;
        if (!src || src.inflight || !isStillRunningSession()) return false;
        const { cues: srcCues, srcBase, translatedMap } = src;
        const winStart = Math.max(0, (Number(centerSec) || 0) - 5);
        const winEnd = winStart + 75;
        const windowIdxs = [];
        for (let i = 0; i < srcCues.length; i++) {
            const c = srcCues[i];
            if (c.end >= winStart && c.start <= winEnd && !translatedMap.has(i)) {
                windowIdxs.push(i);
                if (windowIdxs.length >= 18) break;
            }
        }
        if (!windowIdxs.length) {
            src.coveredUntilSec = Math.max(src.coveredUntilSec, winEnd);
            return false;
        }
        src.inflight = true;
        try {
            const fastOut = await translateCueBatch({
                texts: windowIdxs.map(idx => srcCues[idx].text),
                sourceLang: srcBase || 'auto',
                targetLang: wantBase,
                requestFn
            });
            if (!isStillRunningSession()) return false;
            for (let k = 0; k < windowIdxs.length; k++) {
                const idx = windowIdxs[k];
                const tTxt = fastOut?.[k] || srcCues[idx].text;
                translatedMap.set(idx, String(tTxt || '').replace(/\s+/g, ' ').trim());
                src.coveredUntilSec = Math.max(src.coveredUntilSec, Number(srcCues[idx].end) || 0);
            }
            src.coveredUntilSec = Math.max(src.coveredUntilSec, winEnd - 10);
            const projectProvisionalWords = (srcWords, outTxt, sSec, eSec) => {
                if (!Array.isArray(srcWords) || !srcWords.length) return null;
                const toks = String(outTxt || '').trim().split(/\s+/).filter(Boolean);
                if (!toks.length) return null;
                const wStart = Number(srcWords[0].s) || sSec;
                const wEnd = Math.max(wStart + 0.1, Number(srcWords[srcWords.length - 1].e) || eSec);
                const weights = toks.map(w => Math.max(2, String(w).replace(/[\p{P}\p{S}]/gu, '').length));
                const totW = weights.reduce((a, b) => a + b, 0) || toks.length;
                let acc = 0;
                return toks.map((w, m) => {
                    const ws = +(wStart + (wEnd - wStart) * (acc / totW)).toFixed(2);
                    acc += weights[m];
                    const we = +Math.max(ws + 0.04, wStart + (wEnd - wStart) * (acc / totW)).toFixed(2);
                    return { w, s: ws, e: we };
                });
            };
            provisionalCues = srcCues
                .map((c, idx) => {
                    if (!translatedMap.has(idx)) return null;
                    const txt = translatedMap.get(idx);
                    const pWords = projectProvisionalWords(c.words, txt, c.start, c.end);
                    return { start: c.start, end: c.end, text: txt, ...(pWords ? { words: pWords } : {}) };
                })
                .filter(Boolean);
            cueTimelineVer++;
            if (!isTimeCovered(Number(video?.currentTime) || 0)) {
                ctrl.tickFallbackLoop?.();
            }
            if (provisionalCues.length > 0) {
                markSubtitlesVisiblyActive();
            }
            return true;
        } finally {
            src.inflight = false;
        }
    };

    const applyProvisionalCueSource = async (srcCues, srcLang = '', alreadyTranslated = false) => {
        if (!Array.isArray(srcCues) || !srcCues.length || !isStillRunningSession()) return false;
        if (isTimeCovered(Number(video?.currentTime) || 0)) return false;
        const srcBase = normalizeBaseLang(srcLang);
        const needsTrans = wantBase !== 'none' && wantBase !== 'raw' && !alreadyTranslated && (!srcBase || srcBase !== wantBase);
        if (!needsTrans) {
            provisionalRawSource = null;
            provisionalCues = srcCues.map(c => ({
                start: c.start,
                end: c.end,
                text: String(c.text || '').replace(/\s+/g, ' ').trim(),
                ...(Array.isArray(c.words) && c.words.length ? { words: c.words } : {})
            }));
            cueTimelineVer++;
            ctrl.tickFallbackLoop?.();
            if (provisionalCues.length > 0) {
                markSubtitlesVisiblyActive();
            }
            return true;
        }

        provisionalRawSource = {
            cues: srcCues,
            srcBase,
            translatedMap: new Map(),
            coveredUntilSec: 0,
            inflight: false
        };
        const liveSec = Number(video?.currentTime) || 0;
        const ok = await translateProvisionalWindowNear(liveSec);
        if (ok) return true;
        if (!isStillRunningSession() || !srcCues.length) return false;
        return await translateProvisionalWindowNear(srcCues[0].start);
    };

    const hydrateProvisionalPlayheadCues = async () => {
        if (silentBackground || !isStillRunningSession()) return;
        const curSecNow = Number(video?.currentTime) || 0;
        if (isTimeCovered(curSecNow)) return;

        const ttState = getTtState(win);
        const fastTarget = ttState.cuesByVid?.get(videoId);
        if (fastTarget?.cues?.length && normalizeBaseLang(fastTarget.lang) === wantBase) {
            if (await applyProvisionalCueSource(fastTarget.cues, fastTarget.lang, true)) return;
        }
        const fastOrigin = ttState.originCuesByVid?.get(videoId);
        if (fastOrigin?.cues?.length) {
            if (await applyProvisionalCueSource(fastOrigin.cues, fastOrigin.lang, false)) return;
        }

        const playerPr = player?.getPlayerResponse?.();
        const playerPrValid = playerPr && (!playerPr.videoDetails?.videoId || playerPr.videoDetails.videoId === videoId) ? playerPr : null;
        const initPr = win?.ytInitialPlayerResponse;
        const initPrValid = initPr && (!initPr.videoDetails?.videoId || initPr.videoDetails.videoId === videoId) ? initPr : null;
        const hasKnownCaptionMeta = Boolean(
            fastTarget?.cues?.length ||
            fastOrigin?.cues?.length ||
            playerPrValid?.captions ||
            initPrValid?.captions ||
            (Array.isArray(player?.getOption?.('captions', 'tracklist')) && player.getOption('captions', 'tracklist').length) ||
            typeof win?.fetch === 'function'
        );

        if (hasKnownCaptionMeta && typeof __supratubeTdExports?.tdRecoverRawSubtitleCues === 'function') {
            try {
                const tracklist = player?.getOption?.('captions', 'tracklist');
                const raw = await __supratubeTdExports.tdRecoverRawSubtitleCues({
                    videoId,
                    userLang: wantBase,
                    captionTracksHint: Array.isArray(tracklist) ? tracklist : [],
                    doc,
                    win,
                    requestFn
                });
                if (raw?.cues?.length && await applyProvisionalCueSource(raw.cues, raw.lang, raw.alreadyTranslated)) {
                    return;
                }
            } catch {}
        }

        if (!isStillRunningSession() || typeof win?.fetch !== 'function') return;
        provisionalFallbackTimer = setTimeout(async () => {
            provisionalFallbackTimer = null;
            if (!isStillRunningSession() || provisionalCues.length) return;
            const liveSec = Number(video?.currentTime) || 0;
            if (isTimeCovered(liveSec)) return;
            const segs = torrentSegments || tap?.getSegments?.(videoId, video) || [];
            const activeSeg = segs.find(s => s && s.startSec <= liveSec + 0.5 && s.endSec > liveSec) || segs[0];
            if (!activeSeg) return;
            try {
                let pcm16Slice = null;
                let sliceStartSec = Math.max(0, liveSec - 0.2);
                let sliceEndSec = sliceStartSec + 3.4;
                if (activeSeg.isDirectPcm && activeSeg.pcm16Slice?.length >= 256) {
                    pcm16Slice = activeSeg.pcm16Slice;
                    sliceStartSec = Number(activeSeg.validStartSec ?? activeSeg.startSec) || 0;
                    sliceEndSec = Number(activeSeg.validEndSec ?? activeSeg.endSec) || (sliceStartSec + 3.4);
                } else {
                    const mono16k = await materializeSegmentTo16kPcm(activeSeg, decodeCtxHolder, win, requestFn);
                    if (!isStillRunningSession() || isTimeCovered(Number(video?.currentTime) || 0)) return;
                    const offStart = Math.max(0, Math.round((sliceStartSec - activeSeg.startSec) * 16000));
                    const offEnd = Math.min(mono16k.length, offStart + Math.round(3.4 * 16000));
                    if (offEnd - offStart < 4000) return;
                    pcm16Slice = float32ToPcm16(mono16k.subarray(offStart, offEnd));
                    sliceEndSec = +(sliceStartSec + (offEnd - offStart) / 16000).toFixed(2);
                }
                const hfRes = await transcribePcm16ViaHfSpace(pcm16Slice, requestFn, win);
                if (!hfRes?.ok || !isStillRunningSession() || isTimeCovered(Number(video?.currentTime) || 0)) return;
                const cleaned = cleanInPageWhisperText(hfRes.text || '');
                if (!cleaned) return;
                const finalLine = await translateAiTextImmediate(cleaned, wantBase, requestFn, spokenLang);
                if (!finalLine || !isStillRunningSession() || isTimeCovered(Number(video?.currentTime) || 0)) return;
                const isShortsHere = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
                provisionalCues = [{
                    start: sliceStartSec,
                    end: Math.max(sliceEndSec, sliceStartSec + 3.5),
                    text: formatTraditionalTwoLines(finalLine, isShortsHere ? 24 : 42)
                }];
                cueTimelineVer++;
                ctrl.tickFallbackLoop?.();
            } catch {}
        }, 650);
        if (typeof provisionalFallbackTimer?.unref === 'function') provisionalFallbackTimer.unref();
    };

    if (!silentBackground && !isTimeCovered(Number(video?.currentTime) || 0)) {
        void hydrateProvisionalPlayheadCues();
    }

    const armMseEmptyWatchdog = () => {
        if (silentBackground || mseEmptyTimer || stopped || video?.paused || track.cues.length > 0 || torrentSegments?.length || torrentPending) return;
        const existingSegs = tap?.getSegments?.(videoId, video) || [];
        if (existingSegs.length > 0) return;
        mseEmptyTimer = setTimeout(() => {
            mseEmptyTimer = null;
            if (!isStillRunningSession() || track.cues.length > 0 || torrentSegments?.length || torrentPending || inflightByWorker.some(Boolean)) return;
            const nowSegs = tap?.getSegments?.(videoId, video) || [];
            if (!nowSegs.length && !video?.paused) {
                fallbackToLiveStreaming();
            }
        }, 1400);
        if (typeof mseEmptyTimer?.unref === 'function') mseEmptyTimer.unref();
    };

    if (canTorrentDecode) {
        let torrentSettled = false;
        const settleTorrentTimeout = () => {
            if (torrentSettled) return;
            torrentSettled = true;
            torrentTimeoutTimer = null;
            torrentPending = false;
            if (isStillRunningSession()) armMseEmptyWatchdog();
        };
        torrentTimeoutTimer = setTimeout(settleTorrentTimeout, 5500);
        if (typeof torrentTimeoutTimer?.unref === 'function') torrentTimeoutTimer.unref();

        void resolveTorrentAudioManifest({ videoId, player, doc, win, requestFn }).then(manifest => {
            if (torrentSettled) return;
            torrentSettled = true;
            clearTimeout(torrentTimeoutTimer);
            torrentTimeoutTimer = null;
            torrentPending = false;
            if (!isStillRunningSession()) return;
            const segList = manifest?.mode === 'sidx' && manifest.fragments?.length
                ? manifest.fragments
                : (manifest?.mode === 'pcm16' && manifest.windows?.length ? manifest.windows : null);
            if (segList) {
                torrentSegments = segList;
                effectiveDurationSec = Math.max(effectiveDurationSec, Number(manifest.durationSec) || 0);
                clearTimeout(mseEmptyTimer);
                mseEmptyTimer = null;
                if (bridgeReady) pumpAllWorkers();
                return;
            }
            armMseEmptyWatchdog();
        }).catch(() => {
            if (torrentSettled) return;
            torrentSettled = true;
            clearTimeout(torrentTimeoutTimer);
            torrentTimeoutTimer = null;
            torrentPending = false;
            if (!stopped) armMseEmptyWatchdog();
        });
    }

    const onAudioSeg = ev => {
        if (stopped) return;
        const dVid = ev?.detail?.videoId;
        if (dVid && dVid !== videoId) return;
        clearTimeout(mseEmptyTimer);
        mseEmptyTimer = null;
        pumpAllWorkers();
    };
    const onSeek = () => {
        if (stopped) return;
        const seekSec = Number(video?.currentTime) || 0;
        if (provisionalRawSource && !isTimeCovered(seekSec)) {
            void translateProvisionalWindowNear(seekSec);
        }
        pumpAllWorkers();
    };
    const onPlay = () => {
        if (stopped) return;
        if (!silentBackground && !cornerConfigShown && modelReady) {
            clearTimeout(loadingCapTimer);
            loadingCapTimer = null;
            cornerConfigShown = true;
            showCorner('Haz clic en ⚙ para acceder a la configuración.', 4000);
        }
        armMseEmptyWatchdog();
        armNoCaptionWatchdog();
        pumpAllWorkers();
    };

    const onEvt = ev => {
        const d = ev?.detail;
        if (!d || typeof d !== 'object') return;
        if (d.videoId && d.videoId !== videoId) return;
        if (!isStillRunningSession()) return;

        if (d.kind === 'ack' || d.kind === 'ready' || d.kind === 'lang_detected') {
            clearTimeout(ackTimer);
            ackTimer = null;
            bridgeReady = true;
            if (d.kind === 'ready') {
                modelReady = true;
                clearTimeout(loadingCapTimer);
                loadingCapTimer = null;
                if (!silentBackground) {
                    ctrl.lastWhisperPct = 100;
                    if (!cornerConfigShown) {
                        cornerConfigShown = true;
                        showCorner('Haz clic en ⚙ para acceder a la configuración.', 4000);
                    }
                    armNoCaptionWatchdog();
                }
            }
            if (d.kind === 'lang_detected' && !silentBackground && !ctrl.hasReceivedWhisperCaption && !cornerConfigShown) {
                const langLabel = d.lang === 'es' ? 'Español' : (d.lang === 'en' ? 'Inglés' : String(d.lang || '').toUpperCase());
                showCorner(`Voz detectada (${langLabel}) · pre-transcribiendo fragmentos...`, 0);
            }
            pumpAllWorkers();
            return;
        }
        if (d.kind === 'same_language' && !manualForce && !silentBackground) {
            clearFallbackCaptions(doc, win);
            return;
        }
        if (d.kind === 'progress') {
            if (silentBackground || ctrl.hasReceivedWhisperCaption || modelReady || cornerConfigShown || ctrl.lastWhisperPct >= 100) return;
            if (provisionalCues.length > 0 || isTimeCovered(Number(video?.currentTime) || 0) || hasVisibleOverlayText()) {
                markSubtitlesVisiblyActive();
                return;
            }
            ctrl.lastWhisperPct = Number(d.pct) || 0;
            if (d.phase === 'compiling') {
                showCorner(`Compilando ${formatAsrEngineLabel(engine)}...`, 0);
            } else if (d.pct > 0 && d.pct < 100) {
                showCorner(`Cargando ${formatAsrEngineLabel(engine)} (${d.pct}%)...`, 0);
            }
            return;
        }
        if (d.kind === 'segment_rejected') {
            let wIdx = d.segId ? inflightByWorker.findIndex(j => j && j.segId === d.segId) : -1;
            if (wIdx < 0 && Number.isInteger(d.workerIndex) && d.workerIndex >= 0 && d.workerIndex < workerCount) {
                wIdx = d.workerIndex;
            }
            const rejectedJob = wIdx >= 0 ? inflightByWorker[wIdx] : null;
            if (wIdx >= 0) {
                inflightByWorker[wIdx] = null;
                if (rejectedJob) pendingSubWindowsByWorker[wIdx].unshift(rejectedJob);
            }
            segRejectRecoveryCount++;
            if (segRejectRecoveryCount <= 2) {
                bridgeReady = false;
                dispatchWhisperCmd(win, {
                    action: 'start',
                    videoId,
                    targetLang: effectiveTargetLang,
                    spokenLang,
                    asrEngine: engine,
                    aiAudioLang: prefAudioLang,
                    manualForce: Boolean(manualForce),
                    silentBackground: Boolean(silentBackground),
                    forceInit: true,
                    pretranscribeOnly: true,
                    workerCount
                });
            } else {
                fallbackToLiveStreaming();
            }
            return;
        }
        if (d.kind === 'srt_segment') {
            clearTimeout(ackTimer);
            clearTimeout(mseEmptyTimer);
            clearTimeout(loadingCapTimer);
            clearNoCaptionWatchdog();
            ackTimer = null;
            mseEmptyTimer = null;
            loadingCapTimer = null;
            modelReady = true;
            if (!silentBackground) ctrl.lastWhisperPct = 100;

            if (d.partial) {
                const pCues = Array.isArray(d.cues) ? d.cues.filter(c => c && String(c.text || '').trim()) : [];
                if (pCues.length) {
                    const pStart = Math.max(0, Number(pCues[0].start) || 0);
                    const pEnd = Math.max(pStart + 0.05, Number(pCues[pCues.length - 1].end) || (pStart + 0.5));
                    const segKey = String(d.segId || 'partial');
                    const prevCov = partialRanges.get(segKey);
                    const covStart = Math.max(
                        0,
                        prevCov
                            ? Math.min(prevCov.start, pStart, Number(d.validStartSec ?? d.startSec) || pStart)
                            : Math.min(Number(d.validStartSec ?? d.startSec) || pStart, pStart)
                    );
                    const covEnd = Math.max(prevCov?.end || 0, pEnd, Number(d.coveredEndSec) || pEnd);
                    track.cues = mergeSrtSegmentCues(track.cues, pStart, pEnd, pCues);
                    partialRanges.set(segKey, { start: covStart, end: covEnd });
                    cueTimelineVer++;
                }
                if (!silentBackground) {
                    ctrl.hasReceivedWhisperCaption = track.cues.length > 0;
                    if (!cornerConfigShown) {
                        cornerConfigShown = true;
                        showCorner('Haz clic en ⚙ para acceder a la configuración.', 4000);
                    }
                    ctrl.tickFallbackLoop?.();
                    syncAiSubtitleButtonState(doc, win);
                }
                return;
            }

            const vStart = Number(d.validStartSec ?? d.startSec) || 0;
            const vEnd = Number(d.validEndSec ?? d.endSec) || vStart;
            partialRanges.delete(String(d.segId || 'partial'));
            track.cues = mergeSrtSegmentCues(track.cues, vStart, vEnd, d.cues || []);
            if (vEnd > vStart) track.doneRanges.push({ start: vStart, end: vEnd });
            cueTimelineVer++;

            let wIdx = Number.isInteger(d.workerIndex) && d.workerIndex >= 0 && d.workerIndex < workerCount
                ? d.workerIndex
                : inflightByWorker.findIndex(j => j && j.segId === d.segId);
            if (wIdx < 0 || !inflightByWorker[wIdx]) {
                const bySeg = inflightByWorker.findIndex(j => j && j.segId === d.segId);
                if (bySeg >= 0) wIdx = bySeg;
            }
            const finishedJob = wIdx >= 0 ? inflightByWorker[wIdx] : null;
            if (wIdx >= 0) inflightByWorker[wIdx] = null;
            if (finishedJob?.seq != null) {
                const stillQueued = wIdx >= 0 && pendingSubWindowsByWorker[wIdx].some(j => j.seq === finishedJob.seq);
                if (!stillQueued) inflightSegSeqs.delete(finishedJob.seq);
            }

            if (!silentBackground) {
                ctrl.hasReceivedWhisperCaption = track.cues.length > 0;
                if (!cornerConfigShown) {
                    cornerConfigShown = true;
                    if (video?.paused) {
                        const denom = effectiveDurationSec > 0 ? effectiveDurationSec : Math.max(1, vEnd);
                        const cov = computeCoveredSeconds(track.doneRanges, denom);
                        const pct = Math.min(100, Math.max(1, Math.round((cov / denom) * 100)));
                        showCorner(
                            pct >= 100
                                ? 'Subtítulos IA listos (reproduce el video)'
                                : `Subtítulos IA (${pct}% en segundo plano · reproduce cuando quieras)`,
                            5000
                        );
                    } else {
                        showCorner('Haz clic en ⚙ para acceder a la configuración.', 4000);
                    }
                }
                ctrl.tickFallbackLoop?.();
                syncAiSubtitleButtonState(doc, win);
            }
            pumpAllWorkers();
            return;
        }
        if (d.kind === 'preempted') {
            if (silentBackground) {
                cleanupLocalOnly();
                if (ctrl.bgPreVid === videoId) {
                    ctrl.bgPreVid = null;
                    ctrl.bgPreKey = null;
                    ctrl.stopBgPretranscribe = null;
                }
            } else {
                clearFallbackCaptions(doc, win);
            }
            return;
        }
        if (d.kind === 'error') {
            fallbackToLiveStreaming();
        }
    };

    win?.addEventListener?.('supratube-whisper-evt', onEvt);
    win?.addEventListener?.('supratube-audio-segment', onAudioSeg);
    video?.addEventListener?.('seeked', onSeek, { passive: true });
    video?.addEventListener?.('play', onPlay, { passive: true });

    if (silentBackground) {
        ctrl.stopBgPretranscribe = ({ keepWhisper = false } = {}) => {
            cleanupLocalOnly();
            if (ctrl.bgPreVid === videoId) {
                ctrl.bgPreVid = null;
                ctrl.bgPreKey = null;
                ctrl.stopBgPretranscribe = null;
            }
            if (!keepWhisper && !ctrl.whisperVid && !ctrl.iaDownloadInFlightVid) {
                dispatchWhisperCmd(win, { action: 'stop', videoId });
            }
        };
    } else {
        ctrl.stopPretranscribe = ({ keepWhisper = false } = {}) => {
            cleanupLocalOnly();
            video?.removeAttribute?.('data-supratube-whisper-target');
            if (!keepWhisper) {
                dispatchWhisperCmd(win, { action: 'stop', videoId });
            }
        };
    }

    ackTimer = setTimeout(() => {
        ackTimer = null;
        if (!stopped && !bridgeReady && isStillRunningSession()) {
            fallbackToLiveStreaming();
        }
    }, 8000);
    if (typeof ackTimer?.unref === 'function') ackTimer.unref();

    armMseEmptyWatchdog();
    dispatchWhisperCmd(win, {
        action: 'start',
        videoId,
        targetLang: effectiveTargetLang,
        spokenLang,
        asrEngine: engine,
        aiAudioLang: prefAudioLang,
        manualForce: Boolean(manualForce),
        silentBackground: Boolean(silentBackground),
        forceInit: Boolean(changeNotice),
        pretranscribeOnly: true,
        workerCount
    });
    return true;
}

function startWhisperLiveFallback({
    player,
    video,
    videoId,
    userLang,
    nativeLang = '',
    asrEngine = '',
    aiAudioLang = '',
    doc,
    win,
    requestFn = gmRequest,
    manualForce = false,
    forceInit = false,
    changeNotice = '',
    initialMessage = ''
}) {
    const hasBridge = doc?.documentElement?.dataset?.supratubeWhisperBridge === '1';
    if (!hasBridge && !manualForce) return false;
    const ctrl = getFallbackCtrl(win);
    const wantBase = normalizeBaseLang(userLang) || 'es';
    const effectiveTargetLang = manualForce ? `-${wantBase}` : wantBase;
    const prefAudioLang = (aiAudioLang || readPreferredAiAudioLang(doc) || 'auto');
    const spokenLang = inferVideoSpokenLang(player, doc, win, '', prefAudioLang);
    const effectiveNative = nativeLang || wantBase;
    const engine = resolveAsrEngineChoice(asrEngine || readPreferredAsrEngine(doc, effectiveNative), effectiveNative);

    if (ctrl.whisperVid === videoId) {
        if (manualForce) {
            const wasForced = Boolean(ctrl.whisperManualForce);
            ctrl.whisperManualForce = true;
            ctrl.forceOverlay = true;
            deactivateNativeCcButtonVisual(player, doc, win);
            if (!wasForced) {
                if (!ctrl.hasReceivedWhisperCaption && ctrl.lastWhisperPct < 100) {
                    const msg =
                        ctrl.lastWhisperPct > 0 && ctrl.lastWhisperPct < 100
                            ? `Subtítulos IA (${ctrl.lastWhisperPct}%)...`
                            : (initialMessage || 'Haz clic en ⚙ para acceder a la configuración.');
                    ctrl.showCornerBanner?.(msg, video?.paused ? 0 : 4200);
                }
                dispatchWhisperCmd(win, { action: 'start', videoId, targetLang: effectiveTargetLang, spokenLang, asrEngine: engine, aiAudioLang: prefAudioLang, manualForce: true });
                syncAiSubtitleButtonState(doc, win);
            }
        }
        return true;
    }
    if (typeof ctrl.stopWhisper === 'function') {
        try { ctrl.stopWhisper(); } catch {}
        ctrl.stopWhisper = null;
    }
    if (typeof ctrl.stopLoop === 'function') {
        try { ctrl.stopLoop(); } catch {}
        ctrl.stopLoop = null;
    }

    clearTimeout(ctrl.watchdogTimer);
    ctrl.watchdogTimer = null;
    getTtState(win).onFailureCallbacks.delete(videoId);

    ctrl.activeVid = videoId;
    ctrl.whisperVid = videoId;
    ctrl.whisperManualForce = Boolean(manualForce);
    ctrl.manualOverlayActive = false;
    ctrl.hasReceivedWhisperCaption = false;
    ctrl.lastWhisperPct = 0;
    ctrl.forceOverlay = true;
    try {
        const oldTargets = doc?.querySelectorAll?.('[data-supratube-whisper-target]') || [];
        for (let i = 0; i < oldTargets.length; i++) {
            if (oldTargets[i] !== video) oldTargets[i]?.removeAttribute?.('data-supratube-whisper-target');
        }
    } catch {}
    video?.setAttribute?.('data-supratube-whisper-target', videoId);
    syncWhisperCcButtonVisual(player, doc, win, ctrl, true);
    syncAiSubtitleButtonState(doc, win);

    const isShortsPlayer = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
    const liveSegmenter = createLiveTraditionalSegmenter({
        maxCueChars: isShortsPlayer ? 46 : 76,
        maxLineChars: isShortsPlayer ? 24 : 42
    });
    const cornerLangLabel = formatAiCornerLangLabel(wantBase);
    let fadeTimer = null;
    let bridgeWatchdog = null;
    let waitingPlayBanner = false;
    let gotBridgeReply = false;
    let modelReadyReached = false;
    let cornerConfigShown = false;
    let transSeq = 0;
    ctrl.stopInPageStt = null;

    const mountPrebox = ensureFallbackBox(player, doc, win);
    if (mountPrebox && !ctrl.hasReceivedWhisperCaption) {
        mountPrebox.style.display = 'none';
    }

    const showCornerBanner = (subLine, autoFadeMs = 4200) => {
        if (ctrl.whisperVid !== videoId || ctrl.activeVid !== videoId) return;
        if (!isVideoStillActive(player, win, videoId) || (!ctrl.whisperManualForce && hasVisibleNativeCaptions(player))) {
            clearFallbackCaptions(doc, win);
            return;
        }
        showAiCornerBanner(player, doc, win, { langLabel: cornerLangLabel, subLine, autoFadeMs });
    };
    ctrl.showCornerBanner = showCornerBanner;

    const showLine = (text, autoFadeMs = 0, segMeta = null) => {
        if (ctrl.whisperVid !== videoId || ctrl.activeVid !== videoId) return;
        if (!isVideoStillActive(player, win, videoId) || (!ctrl.whisperManualForce && hasVisibleNativeCaptions(player))) {
            clearFallbackCaptions(doc, win);
            return;
        }
        const formatted = text
            ? (segMeta
                ? liveSegmenter.push(text, { mode: segMeta.mode || 'final', leadPunct: segMeta.leadPunct || '', isShorts: isShortsPlayer })
                : formatTraditionalTwoLines(text, isShortsPlayer ? 24 : 42))
            : '';
        if (!formatted) return;
        if (!cornerConfigShown) {
            cornerConfigShown = true;
            showCornerBanner('Haz clic en ⚙ para acceder a la configuración.', 4200);
        }
        const box = ensureFallbackBox(player, doc, win);
        if (!box) return;
        const segEl = box.children?.[0];
        if (segEl) renderOverlayCaptionLines(segEl, formatted, doc, { isShorts: isShortsPlayer, align: 'center' });
        box.style.display = formatted ? 'block' : 'none';
        if (formatted) reclampFallbackBoxPosition(box, player, doc, win);
        clearTimeout(fadeTimer);
        if (formatted && autoFadeMs > 0) {
            fadeTimer = setTimeout(() => {
                if (ctrl.whisperVid === videoId) {
                    const el = doc?.getElementById?.(FALLBACK_BOX_ID);
                    if (el) el.style.display = 'none';
                }
            }, autoFadeMs);
        }
    };
    ctrl.showWhisperLine = showLine;

    const showManualError = errMsg => {
        const msg = String(errMsg || '').trim();
        clearFallbackCaptions(doc, win);
        if (msg && player && doc) {
            const box = ensureFallbackBox(player, doc, win);
            if (box) {
                const segEl = box.children?.[0];
                const isShorts = Boolean(player.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
                if (segEl) renderOverlayCaptionLines(segEl, `Subtítulos IA: ${msg}`, doc, { isShorts, align: 'center' });
                box.style.display = 'block';
                const clearErrTimer = setTimeout(() => {
                    if (!getFallbackCtrl(win).activeVid) {
                        doc.getElementById?.(FALLBACK_BOX_ID)?.remove?.();
                    }
                }, 2500);
                if (typeof clearErrTimer?.unref === 'function') clearErrTimer.unref();
            }
        }
    };

    const activateInPageFallback = () => {
        if (ctrl.whisperVid !== videoId || ctrl.activeVid !== videoId) return false;
        if (ctrl.stopInPageStt) return true;
        if (bridgeWatchdog) {
            clearTimeout(bridgeWatchdog);
            bridgeWatchdog = null;
        }
        if (!video) {
            if (ctrl.whisperManualForce) showManualError('sin elemento de video');
            else clearFallbackCaptions(doc, win);
            return false;
        }
        const hasAudioHooks =
            typeof video.captureStream === 'function' ||
            typeof video.mozCaptureStream === 'function' ||
            Boolean(video.srcObject) ||
            typeof (win?.AudioContext || win?.webkitAudioContext) === 'function';
        if (!hasAudioHooks && !ctrl.whisperManualForce) {
            clearFallbackCaptions(doc, win);
            return false;
        }
        ctrl.stopInPageStt = startInPageSttFallback({
            player,
            video,
            videoId,
            wantBase,
            doc,
            win,
            requestFn,
            showLine,
            onFatalError: errMsg => {
                if (ctrl.whisperManualForce) showManualError(errMsg);
                else clearFallbackCaptions(doc, win);
            }
        });
        syncAiSubtitleButtonState(doc, win);
        if (ctrl.whisperManualForce && !ctrl.hasReceivedWhisperCaption) {
            if (video.paused) {
                waitingPlayBanner = true;
                showCornerBanner('Subtítulos IA listos (reproduce el video)', 0);
            } else {
                waitingPlayBanner = false;
                showCornerBanner('Haz clic en ⚙ para acceder a la configuración.', 4200);
            }
        }
        return true;
    };

    const noticeText = String(changeNotice || '').trim();
    if (noticeText) {
        cornerConfigShown = true;
        waitingPlayBanner = false;
        showCornerBanner(noticeText, 4500);
    } else if (initialMessage || manualForce) {
        waitingPlayBanner = Boolean(video?.paused);
        showCornerBanner(initialMessage || 'Haz clic en ⚙ para acceder a la configuración.', waitingPlayBanner ? 0 : 4200);
    }

    const onVideoPlay = () => {
        if (ctrl.whisperVid !== videoId || !ctrl.whisperManualForce) return;
        if (waitingPlayBanner && !ctrl.hasReceivedWhisperCaption) {
            waitingPlayBanner = false;
            showCornerBanner('Haz clic en ⚙ para acceder a la configuración.', 4200);
        }
    };
    video?.addEventListener?.('play', onVideoPlay, { passive: true });

    const onEvt = ev => {
        const d = ev?.detail;
        if (!d || typeof d !== 'object') return;
        if (d.videoId && d.videoId !== videoId) return;
        if (ctrl.whisperVid !== videoId) return;
        if (d.kind !== 'error') {
            gotBridgeReply = true;
            if (bridgeWatchdog) {
                clearTimeout(bridgeWatchdog);
                bridgeWatchdog = null;
            }
            if (typeof ctrl.stopInPageStt === 'function') {
                try { ctrl.stopInPageStt(); } catch {}
                ctrl.stopInPageStt = null;
            }
        }

        syncWhisperCcButtonVisual(player, doc, win, ctrl, false);
        if (d.kind === 'ack') {
            return;
        }
        if (d.kind === 'same_language' && !ctrl.whisperManualForce) {
            ctrl.sameLangVideos.add(videoId);
            clearFallbackCaptions(doc, win);
            return;
        }
        if (d.kind === 'progress') {
            if (ctrl.hasReceivedWhisperCaption || modelReadyReached || ctrl.lastWhisperPct >= 100) return;
            ctrl.lastWhisperPct = Number(d.pct) || 0;
            if (d.pct > 0 && d.pct < 100) {
                waitingPlayBanner = false;
                showCornerBanner(`Subtítulos IA (${d.pct}%)...`, 0);
            }
            return;
        }
        if (d.kind === 'waiting_play') {
            if (ctrl.hasReceivedWhisperCaption) return;
            if (ctrl.whisperManualForce) {
                waitingPlayBanner = true;
                showCornerBanner('Subtítulos IA listos (reproduce el video)', 0);
            } else {
                const cBox = doc?.getElementById?.(CORNER_BOX_ID);
                if (cBox?.style) cBox.style.display = 'none';
            }
            return;
        }
        if (d.kind === 'ready') {
            modelReadyReached = true;
            ctrl.lastWhisperPct = 100;
            if (ctrl.hasReceivedWhisperCaption) return;
            if (ctrl.whisperManualForce) {
                if (video?.paused) {
                    waitingPlayBanner = true;
                    showCornerBanner('Subtítulos IA listos (reproduce el video)', 0);
                } else {
                    waitingPlayBanner = false;
                    showCornerBanner('Haz clic en ⚙ para acceder a la configuración.', 4200);
                }
            }
            return;
        }
        if (d.kind === 'lang_detected') {
            if (ctrl.hasReceivedWhisperCaption) return;
            if (ctrl.whisperManualForce) {
                const langLabel = d.lang === 'es' ? 'Español' : (d.lang === 'en' ? 'Inglés' : String(d.lang || '').toUpperCase());
                showCornerBanner(`Voz detectada (${langLabel}) · activando motor rápido...`, 0);
            }
            return;
        }
        if (d.kind === 'caption') {
            modelReadyReached = true;
            ctrl.lastWhisperPct = 100;
            const rawTxt = String(d.raw || '').trim();
            const transTxt = String(d.translated || '').trim();
            const spokenBase = normalizeBaseLang(d.lang || d.locked);
            const segMeta = { mode: d.mode || 'final', leadPunct: d.leadPunct || '' };
            if (!rawTxt && !transTxt && !segMeta.leadPunct) return;

            const rawTl = wantBase === 'none' || wantBase === 'raw';
            const alreadyTranslated = rawTl || Boolean(transTxt && (!rawTxt || transTxt !== rawTxt));
            const foreignBleedInEs = wantBase === 'es' && (rawTxt.match(/\b(?:the|and|that|this|with|for|you|are|was|were|have|has|what|not|but|they|your|can|will)\b/gi) || []).length >= 2;
            const alreadyInTarget = rawTl || Boolean(
                rawTxt && spokenBase && spokenBase === wantBase && !foreignBleedInEs &&
                (isConfirmedTargetLanguage(rawTxt, wantBase) || rawTxt.split(/\s+/).length <= 6)
            );
            if (alreadyTranslated || alreadyInTarget) {
                ctrl.hasReceivedWhisperCaption = true;
                waitingPlayBanner = false;
                syncAiSubtitleButtonState(doc, win);
                showLine(rawTl ? (rawTxt || transTxt) : (alreadyTranslated ? transTxt : rawTxt), 5000, segMeta);
                return;
            }

            const srcLine = rawTxt || transTxt;
            const mySeq = ++transSeq;
            translateAiTextImmediate(srcLine, wantBase, requestFn, spokenBase).then(finalLine => {
                if (
                    mySeq !== transSeq ||
                    ctrl.whisperVid !== videoId ||
                    ctrl.activeVid !== videoId
                ) {
                    return;
                }
                ctrl.hasReceivedWhisperCaption = true;
                waitingPlayBanner = false;
                syncAiSubtitleButtonState(doc, win);
                showLine(finalLine || srcLine, 5000, segMeta);
            }).catch(() => {
                if (
                    mySeq === transSeq &&
                    ctrl.whisperVid === videoId &&
                    ctrl.activeVid === videoId
                ) {
                    ctrl.hasReceivedWhisperCaption = true;
                    waitingPlayBanner = false;
                    syncAiSubtitleButtonState(doc, win);
                    showLine(srcLine, 5000, segMeta);
                }
            });
            return;
        }
        if (d.kind === 'preempted') {
            clearFallbackCaptions(doc, win);
            return;
        }
        if (d.kind === 'error') {
            const hasCompanionStt = doc?.documentElement?.dataset?.maximusBridge === '1';
            if (ctrl.whisperManualForce || hasCompanionStt) {
                if (activateInPageFallback()) return;
            }
            showManualError(ctrl.whisperManualForce ? d.error : '');
        }
    };

    win?.addEventListener?.('supratube-whisper-evt', onEvt);
    ctrl.stopWhisper = ({ keepWhisper = false } = {}) => {
        clearTimeout(fadeTimer);
        if (bridgeWatchdog) {
            clearTimeout(bridgeWatchdog);
            bridgeWatchdog = null;
        }
        if (typeof ctrl.stopInPageStt === 'function') {
            try { ctrl.stopInPageStt(); } catch {}
            ctrl.stopInPageStt = null;
        }
        transSeq++;
        video?.removeEventListener?.('play', onVideoPlay);
        win?.removeEventListener?.('supratube-whisper-evt', onEvt);
        video?.removeAttribute?.('data-supratube-whisper-target');
        if (!keepWhisper) {
            dispatchWhisperCmd(win, { action: 'stop', videoId });
        }
    };

    if (manualForce) {
        bridgeWatchdog = setTimeout(() => {
            bridgeWatchdog = null;
            if (!gotBridgeReply && ctrl.whisperVid === videoId && ctrl.activeVid === videoId && !ctrl.hasReceivedWhisperCaption) {
                activateInPageFallback();
            }
        }, hasBridge ? 8000 : 600);
        if (typeof bridgeWatchdog?.unref === 'function') bridgeWatchdog.unref();
    }

    dispatchWhisperCmd(win, { action: 'start', videoId, targetLang: effectiveTargetLang, spokenLang, asrEngine: engine, aiAudioLang: prefAudioLang, manualForce: Boolean(manualForce), forceInit: Boolean(forceInit || noticeText) });
    return true;
}

async function renderRecoveredOverlaySegments({
    player,
    video,
    videoId,
    recovered,
    sourceLang = '',
    targetBase,
    forceOverlay = true,
    manualOverlay = false,
    doc,
    win,
    requestFn
}) {
    const ctrl = getFallbackCtrl(win);
    const segments = recovered?.segments || [];
    if (!segments.length) return false;

    const isShorts = Boolean(player.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
    const maxChars = isShorts ? 54 : 84;
    const cacheKey = `${videoId}:${targetBase}`;
    const segLang = normalizeBaseLang(recovered?.lang || sourceLang);
    const alreadyInTarget = Boolean(recovered?.alreadyTranslated) || (segLang && segLang === targetBase);

    const prepareOverlay = () => {
        if (ctrl.whisperVid === videoId && ctrl.whisperManualForce) return false;
        if (manualOverlay && ctrl.hasReceivedWhisperCaption) return false;
        if (manualOverlay) {
            if (ctrl.hasReceivedWhisperCaption) return false;
            if (typeof ctrl.stopWhisper === 'function') {
                try { ctrl.stopWhisper(); } catch {}
                ctrl.stopWhisper = null;
            }
            ctrl.whisperVid = null;
            ctrl.whisperManualForce = false;
            ctrl.manualOverlayActive = true;
        }
        ctrl.forceOverlay = Boolean(forceOverlay);
        return true;
    };

    let chunks = null;
    if (alreadyInTarget) {
        chunks = buildChunksForSegments(segments, segments.map(s => s.text), maxChars);
        if (!prepareOverlay()) return false;
        setBoundedCache(ctrl.cache, cacheKey, chunks);
        startFallbackSyncLoop({ player, video, videoId, doc, win, getChunks: () => chunks });
        syncAiSubtitleButtonState(doc, win);
        return true;
    }

    const srcLang = segLang || 'auto';
    const translated = new Array(segments.length);
    const curTime = Number(video.currentTime) || 0;
    let firstIdx = segments.findIndex(s => s.end > curTime);
    if (firstIdx < 0) firstIdx = 0;

    const firstBatchEnd = Math.min(segments.length, firstIdx + 10);
    const firstTexts = segments.slice(firstIdx, firstBatchEnd).map(s => s.text);
    const firstOut = await translateCueBatch({ texts: firstTexts, sourceLang: srcLang, targetLang: targetBase, requestFn });
    if (getActiveVideoIdSafe(player, win) !== videoId || hasVisibleNativeCaptions(player)) return false;

    for (let k = 0; k < firstOut.length; k++) {
        translated[firstIdx + k] = firstOut[k];
    }
    chunks = buildChunksForSegments(segments, translated, maxChars);
    if (!prepareOverlay()) return false;
    startFallbackSyncLoop({ player, video, videoId, doc, win, getChunks: () => chunks });
    syncAiSubtitleButtonState(doc, win);

    const ranges = [];
    for (let i = firstBatchEnd; i < segments.length; i += 15) {
        ranges.push([i, Math.min(segments.length, i + 15)]);
    }
    for (let i = 0; i < firstIdx; i += 15) {
        ranges.push([i, Math.min(firstIdx, i + 15)]);
    }

    for (let r = 0; r < ranges.length; r++) {
        if (ctrl.activeVid !== videoId || getActiveVideoIdSafe(player, win) !== videoId) return true;
        const [s, e] = ranges[r];
        const part = await translateCueBatch({
            texts: segments.slice(s, e).map(seg => seg.text),
            sourceLang: srcLang,
            targetLang: targetBase,
            requestFn
        });
        for (let k = 0; k < part.length; k++) translated[s + k] = part[k];
        chunks = buildChunksForSegments(segments, translated, maxChars);
    }
    if (ctrl.activeVid === videoId) {
        setBoundedCache(ctrl.cache, cacheKey, chunks);
    }
    return true;
}

async function runFallbackSubtitles({
    player,
    videoId,
    sourceLang,
    userLang,
    captionTracks = [],
    doc,
    win,
    requestFn,
    forceOverlay = false,
    allowWhisper = false,
    manualForce = false
}) {
    const ctrl = getFallbackCtrl(win);
    if (ctrl.whisperVid === videoId && ctrl.whisperManualForce) return;
    if (ctrl.sameLangVideos.has(videoId) && !manualForce) return;
    if (ctrl.activeVid === videoId && !manualForce) return;
    if (ctrl.inflightVid === videoId) {
        if (manualForce) ctrl.manualForcePendingVid = videoId;
        return;
    }
    if (hasVisibleNativeCaptions(player)) return;
    const video = resolveActiveVideoElement(player, doc);
    if (!video) return;

    ctrl.inflightVid = videoId;
    try {
        const targetBase = normalizeBaseLang(userLang) || 'es';
        const cacheKey = `${videoId}:${targetBase}`;

        const cachedChunks = ctrl.cache.get(cacheKey) || null;
        if (cachedChunks?.length) {
            ctrl.forceOverlay = Boolean(forceOverlay);
            startFallbackSyncLoop({ player, video, videoId, doc, win, getChunks: () => cachedChunks });
            return;
        }

        const recovered = await obtainRawSegmentsForVideo(videoId, win, { userLang: targetBase, captionTracks, doc, requestFn });
        if (ctrl.whisperVid === videoId && ctrl.whisperManualForce) return;
        const forced = Boolean(manualForce || ctrl.manualForcePendingVid === videoId || ctrl.whisperManualForce);
        if (ctrl.manualForcePendingVid === videoId) ctrl.manualForcePendingVid = null;
        const segments = recovered?.segments || [];
        if (getActiveVideoIdSafe(player, win) !== videoId || hasVisibleNativeCaptions(player)) return;

        const recoveredAudioLang = normalizeBaseLang(
            recovered?.audioLang ||
            sourceLang ||
            detectVideoAudioLang({ captionTracks: recovered?.captionTracks || [] })
        );
        if (!forced && recoveredAudioLang && recoveredAudioLang === targetBase) {
            ctrl.sameLangVideos.add(videoId);
            clearFallbackCaptions(doc, win);
            return;
        }

        if (!segments.length) {
            if (ctrl.whisperVid === videoId && ctrl.whisperManualForce) return;
            if (allowWhisper && (forced || doc?.visibilityState !== 'hidden')) {
                const tap = win?.__supratubeAudioTap;
                const hasBridge = doc?.documentElement?.dataset?.supratubeWhisperBridge === '1';
                const hasTap = Boolean(tap?.installed && typeof tap.getSegments === 'function');
                const canTorrent = Boolean(
                    typeof win?.fetch === 'function' &&
                    (typeof win?.AudioContext === 'function' || typeof win?.webkitAudioContext === 'function' || typeof win?.OfflineAudioContext === 'function')
                );
                if (hasBridge && (hasTap || canTorrent)) {
                    const engine = resolveAsrEngineChoice(readPreferredAsrEngine(doc, targetBase), targetBase);
                    const audioLang = readPreferredAiAudioLang(doc) || 'auto';
                    startAiPretranscribeFallback({
                        player,
                        video,
                        videoId,
                        userLang: targetBase,
                        asrEngine: engine,
                        aiAudioLang: audioLang,
                        srtKey: `${videoId}:${targetBase}:${engine}:${audioLang}`,
                        manualForce: forced,
                        doc,
                        win,
                        requestFn
                    });
                } else {
                    startWhisperLiveFallback({ player, video, videoId, userLang: targetBase, doc, win, requestFn, manualForce: forced });
                }
            }
            return;
        }

        await renderRecoveredOverlaySegments({
            player,
            video,
            videoId,
            recovered,
            sourceLang,
            targetBase,
            forceOverlay,
            manualOverlay: forced,
            doc,
            win,
            requestFn
        });
    } finally {
        if (ctrl.inflightVid === videoId) ctrl.inflightVid = null;
    }
}

function armFallbackWatchdog({ player, decision, videoId, userLang, captionTracks, doc, win, requestFn, delayMs = 1800, skipWhisperFallback = false }) {
    if (!videoId || (!player?.querySelector && !doc?.querySelector)) return;
    const st = getTtState(win);
    const ctrl = getFallbackCtrl(win);
    const targetBase = normalizeBaseLang(userLang);
    const sourceLang = decision.action === 'translate'
        ? decision.sourceTrack?.languageCode
        : decision.track?.languageCode;

    const triggerNow = () => {
        if (ctrl.activeVid === videoId || ctrl.inflightVid === videoId) return;
        if (getActiveVideoIdSafe(player, win) !== videoId) return;
        if (hasVisibleNativeCaptions(player)) return;
        const isShorts = Boolean(player?.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || ''));
        if (!isShorts && typeof player.isSubtitlesOn === 'function' && player.isSubtitlesOn() === false) return;
        runFallbackSubtitles({
            player,
            videoId,
            sourceLang,
            userLang,
            captionTracks,
            doc,
            win,
            requestFn,
            forceOverlay: true,
            allowWhisper: !skipWhisperFallback
        }).catch(() => {});
    };

    if (st.failedByVid.has(videoId) && st.healthyLangByVid.get(videoId) !== targetBase) {
        triggerNow();
        return;
    }

    st.onFailureCallbacks.set(videoId, () => {
        clearTimeout(ctrl.watchdogTimer);
        triggerNow();
    });

    clearTimeout(ctrl.watchdogTimer);
    ctrl.watchdogTimer = setTimeout(() => {
        st.onFailureCallbacks.delete(videoId);
        if (st.healthyLangByVid.get(videoId) === targetBase && decision.action === 'translate') return;
        triggerNow();
    }, delayMs);
}

function isShortsCaptionMenuClick(target) {
    const el = target?.nodeType === 3 ? target.parentElement : target;
    if (!el?.closest) return false;
    if (el.closest(`[data-supratube-ia-menu-item="1"], [data-supratube-td-item="1"], [data-supratube-td-ia-item="1"], #${IA_CC_BTN_ID}, .${IA_CC_BTN_ID}`)) {
        return false;
    }
    const popup = el.closest('ytd-popup-container, tp-yt-iron-dropdown, .ytp-settings-menu');
    if (!popup) return false;
    const item = el.closest('yt-list-item-view-model, [role="menuitemradio"], [role="menuitem"], tp-yt-paper-item, .ytp-menuitem');
    if (!item) return false;
    if (
        item.getAttribute?.('data-supratube-ia-menu-item') === '1' ||
        item.getAttribute?.('data-supratube-td-item') === '1' ||
        item.getAttribute?.('data-supratube-td-ia-item') === '1' ||
        item.querySelector?.('[data-supratube-ia-menu-item="1"], [data-supratube-td-item="1"], [data-supratube-td-ia-item="1"]')
    ) {
        return false;
    }
    const itemText = String(item.textContent || '').trim();
    const captionRe = /subt[ií]tulos|captions|subtitles|traducir autom[aá]ticamente|traducción autom[aá]tica|auto-translate/i;
    if (captionRe.test(itemText)) return true;

    const header = popup.querySelector?.('.ytContextualSheetLayoutHeaderContainer, .ytp-panel-title, yt-panel-header-view-model');
    const headerText = String(header?.textContent || '').trim();
    if (headerText) {
        return captionRe.test(headerText);
    }
    if (
        (item.getAttribute?.('role') === 'menuitemradio' || item.hasAttribute?.('aria-checked')) &&
        !/^(?:0\.\d+|1\.\d+|2(?:\.0+)?|normal)(?:x)?$/i.test(itemText)
    ) {
        return captionRe.test(popup.textContent || '');
    }
    return false;
}

function bindManualCaptionListeners(
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    explicitStorage = null,
    onManualAction = null
) {
    if (!doc || !win) return;
    if (typeof onManualAction === 'function') {
        doc.__supratubeOnManualCaption = onManualAction;
    }
    ensureIaKeyboardShortcut(doc, win);
    if (doc.__supratubeCapListenerBound) return;
    doc.__supratubeCapListenerBound = true;
    const storage = getStorageSafe(explicitStorage);
    const clearAutoFlag = () => {
        try { storage?.setItem(CC_AUTO_STORAGE_KEY, '0'); } catch {}
        try { doc.__supratubeOnManualCaption?.(); } catch {}
    };

    const isDisabledCcClick = ev => {
        const controls = ev.target?.closest?.('.ytp-right-controls, .ytp-chrome-controls');
        if (!controls || typeof ev.clientX !== 'number') return false;
        const cc = controls.querySelector?.('.ytp-subtitles-button');
        if (!cc?.disabled && cc?.getAttribute?.('aria-disabled') !== 'true') return false;
        const r = cc.getBoundingClientRect?.();
        return Boolean(r && r.width > 0 && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom);
    };

    doc.addEventListener('click', ev => {
        if (!ev.isTrusted) return;
        const clickedNormalCc =
            (ev.target?.closest?.('.ytp-subtitles-button') && !ev.target?.closest?.(`#${IA_CC_BTN_ID}`)) ||
            isDisabledCcClick(ev);
        if (clickedNormalCc || isShortsCaptionMenuClick(ev.target)) {
            const ctrl = getFallbackCtrl(win);
            if (ctrl.whisperVid || ctrl.manualOverlayActive) {
                clearFallbackCaptions(doc, win);
            }
            clearAutoFlag();
        }
        const settingsItem = ev.target?.closest?.('.ytp-settings-menu .ytp-menuitem, ytd-menu-service-item-renderer, tp-yt-paper-item');
        if (settingsItem && !ev.target?.closest?.('.ytp-quality-menu')) {
            const menuRoot = settingsItem.closest?.('.ytp-settings-menu, ytd-menu-popup-renderer');
            const panelTitle = String(menuRoot?.querySelector?.('.ytp-panel-title')?.textContent || '').trim();
            const itemTxt = String(settingsItem.textContent || '').trim();
            const isCapMenu = /(?:subt[ií]tulos|captions|subtitles)/i.test(panelTitle);
            const isAudioMenu = /(?:pista de audio|audio track)/i.test(panelTitle);
            const looksLikeAudioChoice = /(?:pista de audio|audio track|\(original\)|\bingl[eé]s\b|\benglish\b|\bespa[ñn]ol\b|\bspanish\b|\bfranc[eé]s\b|\bfrench\b|\balem[aá]n\b|\bgerman\b|\bportugu[eé]s\b|\bportuguese\b)/i.test(itemTxt);
            if (!isCapMenu && (isAudioMenu || looksLikeAudioChoice)) {
                markManualAudioTrackSelection(win, getVideoId(win?.location?.href || ''));
            }
        }
    }, true);

    win.addEventListener('keydown', ev => {
        if (!ev.isTrusted || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (String(ev.key || '').toLowerCase() !== 'c') return;
        const tag = ev.target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || ev.target?.isContentEditable) return;
        clearAutoFlag();
    }, true);
}

function readPlayerSubsOn(player, ccBtn) {
    const playerSubsOn = typeof player.isSubtitlesOn === 'function' ? player.isSubtitlesOn() : null;
    if (playerSubsOn !== null) return Boolean(playerSubsOn);
    return ccBtn?.getAttribute?.('aria-pressed') === 'true' || Boolean(player.getOption?.('captions', 'track')?.languageCode);
}

async function applySmartSubtitles(player, deps = {}) {
    if (!deps.enabled || !player) return false;
    const doc = deps.doc || (typeof document !== 'undefined' ? document : null);
    const win = deps.win || (typeof window !== 'undefined' ? window : null);
    if (win && !win.__supratubeAudioTap && typeof win.MediaSource === 'function') {
        installAudioBufferTap(win);
    }
    const storage = getStorageSafe(deps.storage);
    const scheduleFn = deps.scheduleFn || (fn => setTimeout(fn, 120));
    const requestFn = deps.gmRequestFn || gmRequest;

    const playerVid = getActiveVideoIdSafe(player, win);
    if (deps.expectedVideoId && playerVid && playerVid !== deps.expectedVideoId) {
        return false;
    }
    const targetVideoId = deps.expectedVideoId || playerVid || '';
    if (player.id === 'shorts-player' || isShortsUrl(win?.location?.pathname || '')) {
        ensureShortsCaptionStyle(doc);
    }

    try { player.loadModule?.('captions'); } catch {}

    const pr = player.getPlayerResponse?.() || {};
    const prCaps = pr.captions?.playerCaptionsTracklistRenderer || {};
    const tracklist = player.getOption?.('captions', 'tracklist', { includeAsr: true });
    const audioTrackCaps = player.getAudioTrack?.()?.captionTracks;
    const captionTracks = (Array.isArray(tracklist) && tracklist.length)
        ? tracklist
        : (Array.isArray(prCaps.captionTracks) && prCaps.captionTracks.length
            ? prCaps.captionTracks
            : (Array.isArray(audioTrackCaps) ? audioTrackCaps : []));
    const translationLanguages =
        (Array.isArray(prCaps.translationLanguages) && prCaps.translationLanguages.length)
            ? prCaps.translationLanguages
            : (player.getOption?.('captions', 'translationLanguages') || []);

    const activeTrack = player.getOption?.('captions', 'track');
    const scopedBtn = player.querySelector?.('.ytp-subtitles-button');
    const ccBtn = scopedBtn || (typeof player.querySelector !== 'function' ? doc?.querySelector?.('.ytp-subtitles-button') : null);
    const captionsCurrentlyOn = readPlayerSubsOn(player, ccBtn);
    const autoActivatedByScript = storage?.getItem(CC_AUTO_STORAGE_KEY) === '1';

    const audioSwitch = applyPreferredAudioTrack(player, {
        userLang: deps.userLang,
        videoId: targetVideoId,
        manualOverride: Boolean(deps.manualAudioOverride),
        win
    });
    const videoLang = audioSwitch.activeLang || detectVideoAudioLang({
        activeAudioTrack: player.getAudioTrack?.(),
        availableAudioTracks: player.getAvailableAudioTracks?.(),
        adaptiveFormats: pr.streamingData?.adaptiveFormats,
        captionTracks,
        playerResponse: pr
    });

    const ctrl = getFallbackCtrl(win);
    if (!deps.manualForce && targetVideoId && (
        (ctrl.whisperVid === targetVideoId && ctrl.whisperManualForce) ||
        (ctrl.manualOverlayActive && ctrl.activeVid === targetVideoId) ||
        ctrl.manualForcePendingVid === targetVideoId
    )) {
        return false;
    }
    if (targetVideoId && ctrl.sameLangVideos.has(targetVideoId) && !deps.manualForce) {
        return false;
    }

    const decision = chooseSubtitleAction({
        videoLang,
        userLang: deps.userLang,
        captionTracks,
        translationLanguages,
        captionsCurrentlyOn,
        autoActivatedByScript
    });

    if (decision.action === 'noop') {
        const baseVideo = normalizeBaseLang(videoLang);
        const baseUser = normalizeBaseLang(deps.userLang);
        if (!baseUser || (baseVideo && baseVideo === baseUser) || deps.skipFallbackCheck || !targetVideoId) {
            return false;
        }
        if (captionsCurrentlyOn && !deps.manualForce) return false;
        runFallbackSubtitles({
            player,
            videoId: targetVideoId,
            sourceLang: videoLang || '',
            userLang: deps.userLang,
            captionTracks,
            doc,
            win,
            requestFn,
            forceOverlay: true,
            allowWhisper: !deps.skipWhisperFallback,
            manualForce: Boolean(deps.manualForce)
        }).catch(() => {});
        return true;
    }

    if (decision.action === 'disable') {
        clearFallbackCaptions(doc, win);
        try { player.setOption?.('captions', 'track', {}); } catch {}
        if (readPlayerSubsOn(player, ccBtn)) {
            try { player.toggleSubtitles?.(); } catch {}
        }
        try { storage?.setItem(CC_AUTO_STORAGE_KEY, '0'); } catch {}
        return true;
    }

    const alreadyMatched = captionsCurrentlyOn && isMatchingActiveTrack(activeTrack, decision);
    if (!alreadyMatched) {
        if (!captionsCurrentlyOn) {
            try { storage?.setItem(CC_AUTO_STORAGE_KEY, '1'); } catch {}
        }
        if (decision.action === 'select_native') {
            const tlMatch = findMatchingTracklistItem(tracklist, decision.track);
            const arg = buildPlayerTrackArg(decision.track, null, tlMatch);
            try { player.setOption?.('captions', 'track', arg); } catch {}
            if (!readPlayerSubsOn(player, ccBtn)) {
                try { player.toggleSubtitles?.(); } catch {}
            }
        } else if (decision.action === 'translate') {
            const tlMatch = findMatchingTracklistItem(tracklist, decision.sourceTrack);
            const translatedArg = buildPlayerTrackArg(decision.sourceTrack, decision.translationTarget, tlMatch);
            try { player.setOption?.('captions', 'track', translatedArg); } catch {}
            scheduleFn(() => {
                const nowTrack = player.getOption?.('captions', 'track');
                const wantTarget = normalizeBaseLang(decision.translationTarget.languageCode);
                if (normalizeBaseLang(nowTrack?.translationLanguage?.languageCode) !== wantTarget) {
                    const baseArg = buildPlayerTrackArg(decision.sourceTrack, null, tlMatch);
                    try { player.setOption?.('captions', 'track', baseArg); } catch {}
                    try { player.setOption?.('captions', 'track', translatedArg); } catch {}
                }
                if (!readPlayerSubsOn(player, ccBtn) && !player.getOption?.('captions', 'track')?.languageCode) {
                    try { player.toggleSubtitles?.(); } catch {}
                }
            });
        }
    }

    if (!deps.skipFallbackCheck && targetVideoId) {
        armFallbackWatchdog({
            player,
            decision,
            videoId: targetVideoId,
            userLang: deps.userLang,
            captionTracks,
            doc,
            win,
            requestFn,
            delayMs: deps.fallbackWatchdogMs ?? 1800,
            skipWhisperFallback: Boolean(deps.skipWhisperFallback)
        });
    }

    return true;
}

// Descarga de transcripción (.txt) integrada aquí para compatibilidad automática incluso desde v1.0.3.
const __supratubeTdExports = (() => {
    'use strict';

    const TD_STYLE_ID = 'supratube-td-style';
    const TD_ITEM_ATTR = 'data-supratube-td-item';
    const TD_IA_ITEM_ATTR = 'data-supratube-ia-menu-item';
    const TD_IA_DOWNLOAD_ATTR = 'data-supratube-td-ia-item';
    const TD_THUMB_ATTR = 'data-supratube-thumb-item';
    const TD_TOAST_ID = 'supratube-td-toast';
    const TD_BLOCK_SIZE = 200;
    const TD_HEROICON_SVG_URL = 'https://api.iconify.design/heroicons/arrow-down-tray.svg';
    const TD_HEROICON_FALLBACK_URL = 'https://cdn.jsdelivr.net/npm/heroicons@2.2.0/24/outline/arrow-down-tray.svg';
    const TD_THUMB_ICON_SVG_URL = 'https://api.iconify.design/heroicons/photo.svg';
    const TD_THUMB_ICON_FALLBACK_URL = 'https://cdn.jsdelivr.net/npm/heroicons@2.2.0/24/outline/photo.svg';

    const TD_INNERTUBE_CLIENTS = Object.freeze([
        {
            name: 'ANDROID',
            id: '3',
            context: {
                clientName: 'ANDROID',
                clientVersion: '20.10.38',
                androidSdkVersion: 34,
                osName: 'Android',
                osVersion: '14',
                hl: 'es',
                gl: 'ES'
            }
        },
        {
            name: 'IOS',
            id: '5',
            context: {
                clientName: 'IOS',
                clientVersion: '20.10.4',
                deviceMake: 'Apple',
                deviceModel: 'iPhone16,2',
                osName: 'iPhone',
                osVersion: '17.5.1.21F90',
                hl: 'es',
                gl: 'ES'
            }
        },
        {
            name: 'ANDROID_VR',
            id: '28',
            context: {
                clientName: 'ANDROID_VR',
                clientVersion: '1.62.27',
                androidSdkVersion: 32,
                osName: 'Android',
                osVersion: '12L',
                hl: 'es',
                gl: 'ES'
            }
        },
        {
            name: 'MWEB',
            id: '2',
            context: {
                clientName: 'MWEB',
                clientVersion: '2.20260401.01.00',
                hl: 'es',
                gl: 'ES'
            }
        },
        {
            name: 'WEB_EMBEDDED_PLAYER',
            id: '56',
            context: {
                clientName: 'WEB_EMBEDDED_PLAYER',
                clientVersion: '1.20260401.01.00',
                hl: 'es',
                gl: 'ES'
            }
        }
    ]);

    const TD_LATIN_LANG_RE = /^(?:es|en|pt|fr|it|de|ca|gl|nl|sv|no|da|ro|pl|cs|hu|fi|id|ms|tr)(?:-|$)/i;
    const TD_ROOT_SHORTS_MENU_RE = /(?:descripci[oó]n|description|guardar|playlist|modo ambiente|ambient mode|subt[ií]tulos|captions|subtitles|pantalla completa|full\s*screen|pista de audio|audio track|velocidad|playback speed|no me interesa|not interested|denunciar|report)/i;
    const TD_WATCH_MENU_RE = /(?:preguntar|ask|guardar|save|clip|descargar|download|mostrar transcripci|show transcript|denunciar|report|mirar sin anuncios|premium)/i;
    const TD_FORBIDDEN_CONTAINER_SEL = '#related, ytd-compact-video-renderer, ytd-lockup-view-model, yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-playlist-panel-video-renderer, ytd-comment-view-model, ytd-comment-thread-renderer, ytd-topbar-menu-button-renderer';

    /** Decode entities and normalize caption noise ([Música], >>, musical notes) in a cue string. */
    function cleanTranscriptCueText(rawText, cleanNoise = true) {
        let text = decodeHtmlEntities(String(rawText ?? ''), 2);
        if (cleanNoise) {
            text = text
                .replace(/\[.*?\]/g, '')
                .replace(/\s*>>\s*/g, ' ')
                .replace(/\s*[♪━]\s*/g, ' ');
        }
        return text.replace(/\s+/g, ' ').trim();
    }

    /** Format seconds into YouTube-a-TXT timestamp strings ("0:05", "12:34", "1:02:03"). */
    function formatTranscriptTimestamp(seconds) {
        const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
        const hours = Math.floor(safe / 3600);
        const minutes = Math.floor((safe % 3600) / 60);
        const secs = safe % 60;
        const p2 = n => String(n).padStart(2, '0');
        if (hours > 0) return `${hours}:${p2(minutes)}:${p2(secs)}`;
        return `${minutes}:${p2(secs)}`;
    }

    /** Group subtitle cues into readable <= blockSize character chunks preserving start/end timestamps. */
    function buildTranscriptBlocks(cues, blockSize = TD_BLOCK_SIZE) {
        if (!Array.isArray(cues) || !cues.length) return [];
        const blocks = [];
        let current = null;
        let curLen = 0;

        for (let i = 0; i < cues.length; i++) {
            const raw = cleanTranscriptCueText(cues[i]?.text, true);
            if (!raw) continue;
            const start = Number.isFinite(cues[i]?.start) ? cues[i].start : 0;
            const end = Number.isFinite(cues[i]?.end) && cues[i].end >= start ? cues[i].end : start + 4;

            if (current && curLen + raw.length + 1 <= blockSize) {
                current.end = end;
                current.parts.push(raw);
                curLen += raw.length + 1;
                continue;
            }
            if (current) {
                blocks.push({ start: current.start, end: current.end, text: current.parts.join(' ') });
            }
            current = { start, end, parts: [raw] };
            curLen = raw.length;
        }

        if (current) {
            blocks.push({ start: current.start, end: current.end, text: current.parts.join(' ') });
        }
        return blocks;
    }

    /** Format the full .txt export matching "Youtube a TXT" (title + youtu.be URL + timestamped 200-char blocks). */
    function buildTranscriptTxt(cues, { title = '', videoId = '', blockSize = TD_BLOCK_SIZE } = {}) {
        const blocks = buildTranscriptBlocks(cues, blockSize);
        const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
        const url = videoId ? `https://youtu.be/${videoId}` : '';
        const headParts = [cleanTitle, url].filter(Boolean);
        const head = headParts.length ? `${headParts.join('\n')}\n\n` : '';
        const body = blocks
            .map(b => `${formatTranscriptTimestamp(b.start)}\n${b.text}`)
            .join('\n\n');
        return head + body;
    }

    /** Sanitize video publish date and title into a safe Windows/macOS .txt filename. */
    function sanitizeTranscriptFilename(title, publishDate = '0000-00-00') {
        const dateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(String(publishDate || '').trim());
        const datePrefix = dateMatch ? dateMatch[1] : '0000-00-00';
        const cleanTitle = String(title ?? '')
            .replace(/[\u200b-\u200d\ufeff\u00a0]/g, ' ')
            .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/[. ]+$/g, '')
            .slice(0, 140) || 'Sin titulo';
        return `${datePrefix} ${cleanTitle}.txt`;
    }

    /** Pick the optimal caption track for transcript download relative to the user's IP language. */
    function chooseTranscriptDownloadTrack(captionTracks, userLang = 'es') {
        if (!Array.isArray(captionTracks) || !captionTracks.length) return null;
        const target = normalizeBaseLang(userLang) || 'es';

        const native = findBestNativeCaptionTrack(captionTracks, target);
        if (native) return { ...native, needsTranslate: false };

        const enManual = captionTracks.find(t => normalizeBaseLang(t.languageCode) === 'en' && t.kind !== 'asr');
        if (enManual) return { ...enManual, needsTranslate: target !== 'en' };

        const latinManual = captionTracks.find(t => TD_LATIN_LANG_RE.test(String(t.languageCode || '')) && t.kind !== 'asr');
        if (latinManual) return { ...latinManual, needsTranslate: normalizeBaseLang(latinManual.languageCode) !== target };

        const anyManual = captionTracks.find(t => t.kind !== 'asr');
        if (anyManual) return { ...anyManual, needsTranslate: normalizeBaseLang(anyManual.languageCode) !== target };

        const sourceAuto = findTranslationSourceTrack(captionTracks) || captionTracks[0];
        return {
            ...sourceAuto,
            needsTranslate: normalizeBaseLang(sourceAuto.languageCode) !== target
        };
    }

    function tdEncodeVarint(num) {
        const out = [];
        let n = num >>> 0;
        while (n > 127) {
            out.push((n & 0x7f) | 0x80);
            n >>>= 7;
        }
        out.push(n);
        return out;
    }

    function tdEncodeProtoString(fieldNumber, str) {
        const strVal = String(str ?? '');
        const utf8 = typeof TextEncoder === 'function'
            ? Array.from(new TextEncoder().encode(strVal))
            : Array.from(unescape(encodeURIComponent(strVal)), c => c.charCodeAt(0));
        return [...tdEncodeVarint((fieldNumber << 3) | 2), ...tdEncodeVarint(utf8.length), ...utf8];
    }

    /** Build ordered protobuf parameter candidates for /youtubei/v1/get_transcript fallback queries. */
    function buildGetTranscriptParamsCandidates(videoId, langCode = 'es', kind = 'asr') {
        const vid = String(videoId || '').trim();
        if (!vid) return [];
        const langs = Array.from(new Set([langCode || 'es', 'es', 'es-419', 'en'].filter(Boolean)));
        const kinds = Array.from(new Set([kind ?? 'asr', 'asr', '']));
        const out = [];

        for (const lang of langs.slice(0, 3)) {
            for (const k of kinds.slice(0, 2)) {
                const inner = [
                    ...tdEncodeProtoString(1, k),
                    ...tdEncodeProtoString(2, lang),
                    ...tdEncodeProtoString(3, '')
                ];
                const innerB64 = encodeBase64Bytes(inner);
                out.push(encodeBase64Bytes([...tdEncodeProtoString(1, vid), ...tdEncodeProtoString(2, encodeURIComponent(innerB64)), 0x18, 0x01]));
                out.push(encodeBase64Bytes([...tdEncodeProtoString(1, vid), ...tdEncodeProtoString(2, innerB64), 0x18, 0x01]));
            }
        }
        out.push(encodeBase64Bytes([...tdEncodeProtoString(1, vid), 0x18, 0x01]));
        return Array.from(new Set(out));
    }

    function tdBuildUrlWithParam(rawUrl, key, value) {
        if (!rawUrl) return '';
        const clean = String(rawUrl).replace(/\\u0026/g, '&');
        const re = new RegExp(`([?&])${key}=[^&]*`);
        if (re.test(clean)) return clean.replace(re, `$1${key}=${encodeURIComponent(value)}`);
        return `${clean}${clean.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
    }

    function tdExtractPublishDateFromPr(pr) {
        const mf = pr?.microformat?.playerMicroformatRenderer;
        const raw = mf?.publishDate || mf?.uploadDate || '';
        const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw));
        return m ? m[1] : '0000-00-00';
    }

    function tdCollectTranscriptParams(obj, depth = 0, out = new Set()) {
        if (!obj || typeof obj !== 'object' || depth > 14 || out.size >= 6) return out;
        if (Array.isArray(obj)) {
            for (let i = 0; i < obj.length; i++) tdCollectTranscriptParams(obj[i], depth + 1, out);
            return out;
        }
        if (typeof obj.getTranscriptEndpoint?.params === 'string' && obj.getTranscriptEndpoint.params) {
            out.add(obj.getTranscriptEndpoint.params);
        }
        for (const val of Object.values(obj)) {
            if (val && typeof val === 'object') tdCollectTranscriptParams(val, depth + 1, out);
        }
        return out;
    }

    function tdFindDomTitleAndDate(doc, win, videoId) {
        let title = '';
        let publishDate = '0000-00-00';
        if (!doc) return { title, publishDate };

        const isShorts = isShortsUrl(win?.location?.pathname || '');
        const titleSels = isShorts
            ? [
                'ytd-reel-video-renderer[is-active] yt-shorts-video-title-view-model',
                'ytd-reel-video-renderer[is-active] h2',
                'ytd-reel-video-renderer[is-active] #video-title'
            ]
            : [
                'ytd-watch-metadata h1 yt-formatted-string',
                'ytd-watch-metadata h1',
                '#title h1'
            ];
        for (const sel of titleSels) {
            const el = doc.querySelector?.(sel);
            const txt = String(el?.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt) {
                title = txt;
                break;
            }
        }
        if (!title && doc.title) {
            const cleaned = String(doc.title).replace(/\s*-\s*YouTube$/i, '').trim();
            if (cleaned && !/^YouTube$/i.test(cleaned)) title = cleaned;
        }

        const metaDate = doc.querySelector?.('meta[itemprop="datePublished"], meta[itemprop="uploadDate"]')?.getAttribute?.('content');
        const dm = /^(\d{4}-\d{2}-\d{2})/.exec(String(metaDate || ''));
        if (dm) {
            publishDate = dm[1];
        } else {
            const ldNode = doc.querySelector?.('#microformat script[type="application/ld+json"]');
            const ldMatch = /"uploadDate"\s*:\s*"(\d{4}-\d{2}-\d{2})/.exec(String(ldNode?.textContent || ''));
            if (ldMatch) publishDate = ldMatch[1];
        }

        if (videoId && title === videoId) title = '';
        return { title, publishDate };
    }

    function tdParsePlayerSummary(pr, sourceName) {
        if (!pr || typeof pr !== 'object') return null;
        const vd = pr.videoDetails || {};
        const tracks = pr.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        return {
            source: sourceName,
            videoId: vd.videoId || '',
            title: String(vd.title || '').replace(/\s+/g, ' ').trim(),
            publishDate: tdExtractPublishDateFromPr(pr),
            captionTracks: Array.isArray(tracks) ? tracks : [],
            adaptiveFormats: Array.isArray(pr.streamingData?.adaptiveFormats) ? pr.streamingData.adaptiveFormats : []
        };
    }

    function tdGetYtCfg(win) {
        const ytcfg = win?.ytcfg;
        const fullCtx = ytcfg?.get?.('INNERTUBE_CONTEXT') || null;
        const apiKey = ytcfg?.get?.('INNERTUBE_API_KEY') || '';
        const clientVersion = ytcfg?.get?.('INNERTUBE_CONTEXT_CLIENT_VERSION') || '2.20260401.01.00';
        const clientName = ytcfg?.get?.('INNERTUBE_CONTEXT_CLIENT_NAME') || '1';
        const hl = ytcfg?.get?.('HL') || fullCtx?.client?.hl || 'es';
        const gl = ytcfg?.get?.('GL') || fullCtx?.client?.gl || 'ES';
        const visitorData = ytcfg?.get?.('VISITOR_DATA') || fullCtx?.client?.visitorData || '';
        return { fullCtx, apiKey, clientVersion, clientName, hl, gl, visitorData };
    }

    async function tdPostInnertubeJson({ endpoint, payload, headers = {}, anonymous = false, win, requestFn, timeout = 6500 }) {
        const origin = win?.location?.origin || 'https://www.youtube.com';
        const cfg = tdGetYtCfg(win);
        const keyPart = cfg.apiKey ? `&key=${encodeURIComponent(cfg.apiKey)}` : '';
        const url = `${origin}/youtubei/v1/${endpoint}?prettyPrint=false${keyPart}`;
        const rawParse = typeof win?.__supratubeNativeJsonParse === 'function' ? win.__supratubeNativeJsonParse : JSON.parse;
        const rawStringify = typeof win?.__supratubeNativeJsonStringify === 'function' ? win.__supratubeNativeJsonStringify : JSON.stringify;
        const bodyStr = rawStringify(payload);
        const reqHeaders = { 'Content-Type': 'application/json', ...headers };

        if (typeof win?.fetch === 'function') {
            try {
                const resp = await win.fetch(url, {
                    method: 'POST',
                    credentials: anonymous ? 'omit' : 'include',
                    headers: reqHeaders,
                    body: bodyStr,
                    __stInternalProbe: true
                });
                if (resp?.ok) {
                    const txt = typeof resp.text === 'function' ? await resp.text() : rawStringify(await resp.json());
                    return { status: resp.status || 200, data: rawParse(txt) };
                }
                if (resp?.status === 400 || resp?.status === 403 || resp?.status === 429) {
                    return { status: resp.status, data: null };
                }
            } catch {}
        }

        if (typeof requestFn === 'function') {
            try {
                const res = await requestFn(url, {
                    method: 'POST',
                    headers: reqHeaders,
                    body: bodyStr,
                    anonymous,
                    timeout
                });
                if (res?.status === 200 && res.text) {
                    return { status: 200, data: rawParse(res.text) };
                }
                return { status: res?.status || 0, data: null };
            } catch {}
        }
        return { status: 0, data: null };
    }

    async function tdResolveVideoMetadata({ videoId, titleHint = '', dateHint = '0000-00-00', doc, win, requestFn }) {
        const domInfo = tdFindDomTitleAndDate(doc, win, videoId);
        const hasExplicitHint = Boolean(String(titleHint || '').trim());
        let title = String(titleHint || '').trim();
        let publishDate = /^(\d{4}-\d{2}-\d{2})/.test(String(dateHint || '')) && dateHint !== '0000-00-00'
            ? dateHint.slice(0, 10)
            : domInfo.publishDate;
        let captionTracks = [];
        let audioLang = '';

        const absorbPr = pr => {
            if (!pr || (pr.videoDetails?.videoId && pr.videoDetails.videoId !== videoId)) return;
            const summary = tdParsePlayerSummary(pr, 'DOM');
            if (!summary) return;
            if (!hasExplicitHint && summary.title) title = summary.title;
            if (publishDate === '0000-00-00' && summary.publishDate !== '0000-00-00') publishDate = summary.publishDate;
            if (!captionTracks.length && summary.captionTracks.length) captionTracks = summary.captionTracks;
            if (!audioLang) {
                audioLang = detectVideoAudioLang({
                    adaptiveFormats: summary.adaptiveFormats,
                    captionTracks: summary.captionTracks
                });
            }
        };

        const player = selectActivePlayer(doc, win?.location?.pathname || '', videoId);
        try { absorbPr(player?.getPlayerResponse?.()); } catch {}
        try {
            const pVid = player?.getVideoData?.()?.video_id;
            const audioCaps = (!pVid || pVid === videoId) ? player?.getAudioTrack?.()?.captionTracks : null;
            if (!captionTracks.length && Array.isArray(audioCaps) && audioCaps.length) {
                captionTracks = audioCaps;
            }
        } catch {}
        try { absorbPr(win?.ytInitialPlayerResponse); } catch {}

        const cfg = tdGetYtCfg(win);
        if (!captionTracks.length || publishDate === '0000-00-00' || !title) {
            const webRes = await tdPostInnertubeJson({
                endpoint: 'player',
                payload: {
                    context: {
                        client: {
                            clientName: 'WEB',
                            clientVersion: cfg.clientVersion,
                            hl: cfg.hl,
                            gl: cfg.gl,
                            ...(cfg.visitorData ? { visitorData: cfg.visitorData } : {})
                        }
                    },
                    videoId,
                    contentCheckOk: true,
                    racyCheckOk: true
                },
                headers: {
                    'X-YouTube-Client-Name': '1',
                    'X-YouTube-Client-Version': String(cfg.clientVersion)
                },
                anonymous: false,
                win,
                requestFn
            });
            absorbPr(webRes.data);
        }

        if (!title) title = domInfo.title;

        const clientTrackSets = [];
        if (captionTracks.length) {
            clientTrackSets.push({ source: 'WEB', tracks: captionTracks });
        }

        // Query ANDROID first, then probe remaining Innertube clients in parallel if needed.
        let checkedMobileClients = false;
        const needsMobileClient = !captionTracks.length;
        if (needsMobileClient) {
            checkedMobileClients = true;
            const results = await tdProbeInnertubeClients(videoId, cfg, win, requestFn);
            for (const { cli, sum } of results) {
                if (!sum) continue;
                if (!title && sum.title) title = sum.title;
                if (publishDate === '0000-00-00' && sum.publishDate !== '0000-00-00') publishDate = sum.publishDate;
                if (!audioLang) {
                    audioLang = detectVideoAudioLang({
                        adaptiveFormats: sum.adaptiveFormats,
                        captionTracks: sum.captionTracks
                    });
                }
                if (sum.captionTracks.length) {
                    clientTrackSets.push({ source: cli.name, tracks: sum.captionTracks });
                    if (!captionTracks.length) captionTracks = sum.captionTracks;
                }
            }
        }

        return {
            title: title || videoId,
            publishDate,
            captionTracks,
            clientTrackSets,
            audioLang,
            checkedMobileClients
        };
    }

    async function tdFetchTrackCues(baseUrl, targetLang, needsTranslate, win, requestFn) {
        if (!baseUrl) return null;
        const formats = ['json3', 'srv3', 'vtt'];
        const urls = [];
        if (needsTranslate && targetLang) {
            for (const fmt of formats) {
                urls.push({ url: tdBuildUrlWithParam(tdBuildUrlWithParam(baseUrl, 'tlang', targetLang), 'fmt', fmt), lang: targetLang });
            }
        }
        for (const fmt of formats) {
            urls.push({ url: tdBuildUrlWithParam(baseUrl, 'fmt', fmt), lang: '' });
        }
        urls.push({ url: String(baseUrl).replace(/\\u0026/g, '&'), lang: '' });

        for (let i = 0; i < urls.length; i++) {
            const entry = urls[i];
            let status = 0;
            let text = '';
            if (typeof win?.fetch === 'function') {
                try {
                    const resp = await win.fetch(entry.url, { credentials: 'include' });
                    status = resp?.status || 0;
                    if (status === 200) text = await resp.text();
                } catch {}
            }
            if (status === 0 && typeof requestFn === 'function') {
                try {
                    const res = await requestFn(entry.url, { method: 'GET', timeout: 6000 });
                    status = res?.status || 0;
                    if (status === 200) text = res.text || '';
                } catch {}
            }
            if (status === 429) {
                return { rateLimited: true, cues: [] };
            }
            if (status === 200 && text) {
                const parsed = parseTimedtextResponseText(text);
                if (parsed.length) return { rateLimited: false, cues: parsed, lang: entry.lang };
            }
        }
        return { rateLimited: false, cues: [] };
    }

    async function tdFetchClientSummary(cli, videoId, cfg, win, requestFn) {
        const res = await tdPostInnertubeJson({
            endpoint: 'player',
            payload: {
                context: {
                    client: {
                        ...cli.context,
                        ...(cfg.visitorData ? { visitorData: cfg.visitorData } : {})
                    },
                    ...(cli.name === 'WEB_EMBEDDED_PLAYER' ? { thirdParty: { embedUrl: 'https://www.youtube.com/' } } : {})
                },
                videoId,
                contentCheckOk: true,
                racyCheckOk: true
            },
            headers: {
                'X-YouTube-Client-Name': cli.id,
                'X-YouTube-Client-Version': cli.context.clientVersion,
                ...(cfg.visitorData ? { 'X-Goog-Visitor-Id': cfg.visitorData } : {})
            },
            anonymous: true,
            win,
            requestFn
        });
        return { cli, sum: tdParsePlayerSummary(res.data, cli.name) };
    }

    async function tdProbeInnertubeClients(videoId, cfg, win, requestFn) {
        if (!TD_INNERTUBE_CLIENTS.length) return [];
        const first = await tdFetchClientSummary(TD_INNERTUBE_CLIENTS[0], videoId, cfg, win, requestFn)
            .catch(() => ({ cli: TD_INNERTUBE_CLIENTS[0], sum: null }));
        if (first?.sum?.captionTracks?.length) return [first];
        const rest = await Promise.all(
            TD_INNERTUBE_CLIENTS.slice(1).map(cli =>
                tdFetchClientSummary(cli, videoId, cfg, win, requestFn).catch(() => ({ cli, sum: null }))
            )
        );
        return [first, ...rest];
    }

    async function tdFetchMobileCaptionTracks(videoId, cfg, win, requestFn) {
        const results = await tdProbeInnertubeClients(videoId, cfg, win, requestFn);
        for (const { sum } of results) {
            if (sum?.captionTracks?.length) return sum.captionTracks;
        }
        return [];
    }

    async function tdFetchViaGetTranscript(videoId, chosenTrack, doc, win, requestFn) {
        const cfg = tdGetYtCfg(win);
        const paramSet = new Set();
        if (win?.ytInitialData) {
            const initialVid = win.ytInitialData?.currentVideoEndpoint?.watchEndpoint?.videoId;
            if (!initialVid || initialVid === videoId) {
                tdCollectTranscriptParams(win.ytInitialData, 0, paramSet);
            }
        }
        if (!paramSet.size) {
            const nextRes = await tdPostInnertubeJson({
                endpoint: 'next',
                payload: {
                    context: cfg.fullCtx || { client: { clientName: 'WEB', clientVersion: cfg.clientVersion, hl: cfg.hl, gl: cfg.gl } },
                    videoId
                },
                headers: { 'X-YouTube-Client-Name': '1', 'X-YouTube-Client-Version': String(cfg.clientVersion) },
                anonymous: false,
                win,
                requestFn
            });
            if (nextRes.data) tdCollectTranscriptParams(nextRes.data, 0, paramSet);
        }
        const hadKnownParam = paramSet.size > 0;
        for (const p of buildGetTranscriptParamsCandidates(videoId, chosenTrack?.languageCode || 'es', chosenTrack?.kind ?? 'asr')) {
            paramSet.add(p);
        }

        const candidates = Array.from(paramSet).slice(0, 5);
        const context = cfg.fullCtx || {
            client: {
                clientName: 'WEB',
                clientVersion: cfg.clientVersion,
                hl: cfg.hl,
                gl: cfg.gl,
                ...(cfg.visitorData ? { visitorData: cfg.visitorData } : {})
            }
        };
        const headers = {
            'X-YouTube-Client-Name': String(cfg.clientName || '1'),
            'X-YouTube-Client-Version': String(cfg.clientVersion)
        };

        const queryTranscript = params => tdPostInnertubeJson({
            endpoint: 'get_transcript',
            payload: { context, params },
            headers,
            anonymous: false,
            win,
            requestFn
        });

        let batch = candidates;
        if (hadKnownParam && candidates.length) {
            const firstRes = await queryTranscript(candidates[0]);
            if (firstRes.data) {
                const parsed = parseTranscriptPanelResponse(firstRes.data);
                if (parsed.length) return parsed;
            }
            if (firstRes.status === 400 || firstRes.status === 403 || firstRes.status === 429) return [];
            batch = candidates.slice(1);
        }
        if (batch.length) {
            const rest = await Promise.all(batch.map(p => queryTranscript(p).catch(() => ({ status: 0, data: null }))));
            for (const res of rest) {
                if (res.data) {
                    const parsed = parseTranscriptPanelResponse(res.data);
                    if (parsed.length) return parsed;
                }
            }
        }
        return [];
    }

    function tdReadDomTranscriptSegments(doc) {
        if (!doc?.querySelectorAll) return [];
        const nodes = doc.querySelectorAll('ytd-transcript-segment-renderer, transcript-segment-view-model');
        const cues = [];
        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const tsEl = node.querySelector?.('.segment-timestamp, .ytwTranscriptSegmentViewModelTimestamp');
            const txtEl = node.querySelector?.('.segment-text, yt-formatted-string, span[role="text"], .yt-core-attributed-string');
            const body = String(txtEl?.textContent || '').replace(/\s+/g, ' ').trim();
            if (!body) continue;
            const sec = parseTimestampSeconds(tsEl?.textContent || '0:00');
            cues.push({
                start: Number.isFinite(sec) ? sec : 0,
                end: (Number.isFinite(sec) ? sec : 0) + 3,
                text: body
            });
        }
        return cues;
    }

    function tdLooksLikeSpanish(cues) {
        const sample = cues.slice(0, 12).map(c => String(c.text || '').toLowerCase()).join(' ');
        if (/[áéíóúñü¿¡]/.test(sample)) return true;
        const esHits = (sample.match(/\b(?:que|de|la|el|en|y|un|una|los|las|para|por|con|como|pero|más|este|esta)\b/g) || []).length;
        const enHits = (sample.match(/\b(?:the|and|that|with|this|for|you|are|was|have|from|they|what)\b/g) || []).length;
        return esHits > enHits;
    }

    function tdInferCueLang({ explicitLang, cues, meta, baseUser }) {
        const normExplicit = normalizeBaseLang(explicitLang);
        if (normExplicit) return normExplicit;

        const trackLangs = Array.from(new Set((meta.captionTracks || []).map(t => normalizeBaseLang(t.languageCode)).filter(Boolean)));
        if (trackLangs.length === 1) return trackLangs[0];

        if (baseUser === 'es' && cues.length) {
            return tdLooksLikeSpanish(cues) ? 'es' : (meta.audioLang || 'auto');
        }
        if (meta.audioLang) return meta.audioLang;
        return trackLangs[0] || 'auto';
    }

    async function tdTranslateCuesInBatches(cues, sourceLang, targetLang, requestFn) {
        const translated = [];
        let idx = 0;
        while (idx < cues.length) {
            const batch = [];
            let encodedLen = 0;
            while (idx < cues.length && batch.length < 25) {
                const clean = cleanTranscriptCueText(cues[idx].text, false);
                const cost = encodeURIComponent(`${clean}\n`).length;
                if (batch.length > 0 && encodedLen + cost > 1300) break;
                batch.push({ ...cues[idx], clean });
                encodedLen += cost;
                idx++;
            }
            const texts = batch.map(b => b.clean);
            const outTexts = await translateCueBatch({
                texts,
                sourceLang: sourceLang || 'auto',
                targetLang,
                requestFn
            });
            for (let j = 0; j < batch.length; j++) {
                translated.push({
                    ...batch[j],
                    text: outTexts[j] || batch[j].clean
                });
            }
        }
        return translated;
    }

    function tdIsServerTranslatedResponse(cues, returnedLang, origLang, baseUser) {
        if (!returnedLang || origLang === baseUser) return false;
        if (baseUser !== 'es') return true;
        return tdLooksLikeSpanish(cues);
    }

    /** Shared 7-layer YouTube caption/transcript recovery used by both live subtitles and TXT export. */
    async function tdRecoverRawSubtitleCues({
        videoId,
        userLang = 'es',
        titleHint = '',
        dateHint = '0000-00-00',
        captionTracksHint = [],
        doc = typeof document !== 'undefined' ? document : null,
        win = typeof window !== 'undefined' ? window : null,
        requestFn = gmRequest
    } = {}) {
        const vid = String(videoId || getVideoId(win?.location?.href || '') || '').trim();
        const baseUser = normalizeBaseLang(userLang) || 'es';
        const meta = await tdResolveVideoMetadata({ videoId: vid, titleHint, dateHint, doc, win, requestFn });
        if (!meta.captionTracks.length && Array.isArray(captionTracksHint) && captionTracksHint.length) {
            meta.captionTracks = captionTracksHint;
            if (!meta.audioLang) {
                meta.audioLang = detectVideoAudioLang({ captionTracks: meta.captionTracks });
            }
        }
        const chosen = chooseTranscriptDownloadTrack(meta.captionTracks, baseUser);

        let cues = [];
        let sourceLang = '';
        let alreadyTranslated = false;
        const st = getTtState(win);

        // Layer 1a: Live timedtext cache captured during playback.
        const cachedOrigin = st.originCuesByVid.get(vid);
        if (cachedOrigin?.cues?.length) {
            const cachedBase = normalizeBaseLang(cachedOrigin.lang);
            if (!chosen || normalizeBaseLang(chosen.languageCode) === cachedBase || cachedBase === baseUser) {
                cues = cachedOrigin.cues;
                sourceLang = cachedBase;
            }
        }

        // Layer 1b: Captured / PerformanceObserver PO-token timedtext URL.
        const perfRawUrl = st.rawUrlsByVid.get(vid) || collectPerformanceTimedtextUrl(win, vid);
        if (!cues.length && perfRawUrl && (!st.directBlockedByVid.has(vid) || perfRawUrl.includes('pot=')) && typeof win?.fetch === 'function') {
            try {
                const resp = await win.fetch(perfRawUrl, { credentials: 'include' });
                if (resp?.ok) {
                    const parsed = parseTimedtextResponseText(await resp.text());
                    if (parsed.length) {
                        cues = parsed;
                        sourceLang = normalizeBaseLang(new URL(perfRawUrl).searchParams.get('lang'));
                        st.originCuesByVid.set(vid, { lang: sourceLang, cues: parsed, ts: Date.now() });
                    }
                }
            } catch {}
        }

        // Layer 1c: Direct track fetch on active tracks; retry via ANDROID/IOS/ANDROID_VR/MWEB on empty/429.
        const rateLimited = st.directBlockedByVid.has(vid);
        if (!cues.length && chosen?.baseUrl && !rateLimited) {
            const directRes = await tdFetchTrackCues(chosen.baseUrl, baseUser, chosen.needsTranslate, win, requestFn);
            if (!directRes?.rateLimited && directRes?.cues?.length) {
                cues = directRes.cues;
                const origLang = normalizeBaseLang(chosen.languageCode);
                const serverTranslated = tdIsServerTranslatedResponse(cues, directRes.lang, origLang, baseUser);
                alreadyTranslated = serverTranslated;
                sourceLang = serverTranslated ? normalizeBaseLang(directRes.lang) : origLang;
            }
        }

        if (!cues.length && !meta.checkedMobileClients) {
            const cfg = tdGetYtCfg(win);
            const mobileTracks = await tdFetchMobileCaptionTracks(vid, cfg, win, requestFn);
            if (mobileTracks.length) {
                if (!meta.captionTracks.length) meta.captionTracks = mobileTracks;
                if (!meta.audioLang) meta.audioLang = detectVideoAudioLang({ captionTracks: mobileTracks });
                const mobileChosen = chooseTranscriptDownloadTrack(mobileTracks, baseUser);
                const mobRes = await tdFetchTrackCues(mobileChosen.baseUrl, baseUser, mobileChosen.needsTranslate, win, requestFn);
                if (mobRes?.cues?.length) {
                    cues = mobRes.cues;
                    const origLang = normalizeBaseLang(mobileChosen.languageCode);
                    const serverTranslated = tdIsServerTranslatedResponse(cues, mobRes.lang, origLang, baseUser);
                    alreadyTranslated = serverTranslated;
                    sourceLang = serverTranslated ? normalizeBaseLang(mobRes.lang) : origLang;
                }
            }
        }

        // Layer 1d + 1e: Innertube get_panel and /next + get_transcript in parallel.
        if (!cues.length) {
            const [panelCues, trCues] = await Promise.all([
                fetchTranscriptViaGetPanel(vid, win).catch(() => []),
                tdFetchViaGetTranscript(vid, chosen, doc, win, requestFn).catch(() => [])
            ]);
            const bestCues = panelCues.length ? panelCues : trCues;
            if (bestCues.length) {
                cues = bestCues;
                sourceLang = tdInferCueLang({ explicitLang: '', cues: bestCues, meta, baseUser });
            }
        }

        // Layer 1f: Active /watch DOM transcript panel segments.
        if (!cues.length && !isShortsUrl(win?.location?.pathname || '') && getVideoId(win?.location?.href || '') === vid) {
            const domCues = tdReadDomTranscriptSegments(doc);
            if (domCues.length) {
                cues = domCues;
                sourceLang = tdInferCueLang({ explicitLang: '', cues: domCues, meta, baseUser });
            }
        }

        const effectiveSource = sourceLang || tdInferCueLang({ explicitLang: '', cues, meta, baseUser });
        return {
            videoId: vid,
            segments: cues,
            cues,
            lang: effectiveSource,
            alreadyTranslated,
            audioLang: meta.audioLang || detectVideoAudioLang({ captionTracks: meta.captionTracks }),
            captionTracks: meta.captionTracks,
            meta
        };
    }

    /** Multi-layer single video / Short transcript extractor, translator, and .txt formatter. */
    async function extractVideoTranscript({
        videoId,
        userLang = 'es',
        titleHint = '',
        dateHint = '0000-00-00',
        doc = typeof document !== 'undefined' ? document : null,
        win = typeof window !== 'undefined' ? window : null,
        requestFn = gmRequest
    } = {}) {
        const vid = String(videoId || getVideoId(win?.location?.href || '') || '').trim();
        if (!vid) {
            const err = new Error('No se detectó el ID del video');
            err.noCaptions = true;
            throw err;
        }

        const baseUser = normalizeBaseLang(userLang) || 'es';
        const recovered = await tdRecoverRawSubtitleCues({
            videoId: vid,
            userLang: baseUser,
            titleHint,
            dateHint,
            doc,
            win,
            requestFn
        });
        let cues = recovered.cues;
        const meta = recovered.meta;

        if (!cues.length) {
            const err = new Error('Este video no tiene transcripción ni subtítulos disponibles');
            err.noCaptions = true;
            throw err;
        }

        let translated = Boolean(recovered.alreadyTranslated);
        const effectiveSource = tdInferCueLang({ explicitLang: recovered.lang, cues, meta, baseUser });
        if (!translated && effectiveSource !== baseUser) {
            cues = await tdTranslateCuesInBatches(cues, effectiveSource, baseUser, requestFn);
            translated = true;
        }

        const text = buildTranscriptTxt(cues, {
            title: meta.title,
            videoId: vid,
            blockSize: TD_BLOCK_SIZE
        });
        if (!text.trim()) {
            const err = new Error('Transcripción vacía');
            err.noCaptions = true;
            throw err;
        }

        return {
            videoId: vid,
            title: meta.title,
            publishDate: meta.publishDate,
            lang: translated ? baseUser : effectiveSource,
            translated,
            cueCount: cues.length,
            filename: sanitizeTranscriptFilename(meta.title, meta.publishDate),
            text
        };
    }

    function tdTriggerBlobDownload(doc, content, filename) {
        if (!doc) return;
        const bytes = typeof TextEncoder === 'function'
            ? new TextEncoder().encode(content)
            : content;
        const blob = new Blob([bytes], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = doc.createElement('a');
        a.href = url;
        a.download = filename;
        a.rel = 'noopener';
        a.style.display = 'none';
        a.addEventListener?.('click', e => e.stopPropagation?.());
        (doc.body || doc.documentElement).appendChild(a);
        a.click();
        setTimeout(() => {
            try { a.remove?.(); } catch {}
            try { URL.revokeObjectURL(url); } catch {}
        }, 10000);
    }

    async function tdCopyTextToClipboard(win, doc, text) {
        if (typeof GM_setClipboard === 'function') {
            try {
                GM_setClipboard(text, 'text');
                return true;
            } catch {}
        }
        try {
            if (win?.navigator?.clipboard?.writeText) {
                await win.navigator.clipboard.writeText(text);
                return true;
            }
        } catch {}
        try {
            if (doc?.createElement && typeof doc.execCommand === 'function') {
                const ta = doc.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                ta.style.pointerEvents = 'none';
                (doc.body || doc.documentElement).appendChild(ta);
                ta.select();
                const ok = doc.execCommand('copy');
                ta.remove();
                return Boolean(ok);
            }
        } catch {}
        return false;
    }

    function tdEnsureStyles(doc) {
        if (!doc?.createElement || doc.getElementById?.(TD_STYLE_ID)) return;
        const style = doc.createElement('style');
        style.id = TD_STYLE_ID;
        style.textContent = `
            .supratube-td-menuitem {
                display: flex;
                align-items: center;
                gap: 16px;
                box-sizing: border-box;
                width: 100%;
                min-height: 40px;
                padding: 0 16px;
                border: 0;
                margin: 0;
                background: transparent;
                color: var(--yt-spec-text-primary, #0f0f0f);
                font-family: "Roboto", "Arial", sans-serif;
                font-size: 14px;
                font-weight: 400;
                line-height: 20px;
                white-space: nowrap;
                text-align: left;
                cursor: pointer;
                user-select: none;
                transition: background-color 0.12s ease;
            }
            .supratube-td-menuitem.supratube-td-shorts {
                gap: 12px;
                padding: 0 16px;
                min-height: 40px;
            }
            .supratube-td-menuitem.supratube-td-watch {
                gap: 16px;
                padding: 0 12px 0 16px;
                min-height: 36px;
            }
            .supratube-td-menuitem.supratube-td-dark {
                color: var(--yt-spec-text-primary, #f1f1f1);
            }
            .supratube-td-menuitem:hover,
            .supratube-td-menuitem:focus-visible {
                background-color: var(--yt-spec-10-percent-layer, rgba(128, 128, 128, 0.14));
                outline: none;
            }
            .supratube-td-menuitem[data-busy="1"] {
                opacity: 0.72;
                cursor: wait;
            }
            .supratube-td-menuitem .supratube-td-icon {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 24px;
                height: 24px;
                flex-shrink: 0;
                color: inherit;
            }
            .supratube-td-menuitem .supratube-td-icon svg {
                display: block;
                width: 22px;
                height: 22px;
                pointer-events: none;
            }
            .supratube-td-menuitem .supratube-td-icon-img {
                display: block;
                width: 22px;
                height: 22px;
                object-fit: contain;
                pointer-events: none;
                filter: brightness(0) invert(0.06);
            }
            html[dark] .supratube-td-menuitem .supratube-td-icon-img,
            .supratube-td-menuitem.supratube-td-dark .supratube-td-icon-img {
                filter: brightness(0) invert(0.945);
            }
            .supratube-td-menuitem .supratube-td-label {
                flex: 1 1 auto;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .supratube-td-menuitem .supratube-td-sublabel {
                margin-left: auto;
                padding-left: 12px;
                font-size: 12px;
                opacity: 0.72;
                flex-shrink: 0;
            }
            #${TD_TOAST_ID} {
                position: fixed;
                left: 50%;
                bottom: 24px;
                transform: translateX(-50%);
                z-index: 999999;
                padding: 10px 16px;
                border-radius: 8px;
                background: rgba(15, 15, 18, 0.94);
                color: #f8fafc;
                border: 1px solid rgba(255, 255, 255, 0.14);
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
                font: 500 13px/1.4 "Roboto", "Arial", sans-serif;
                pointer-events: none;
                white-space: nowrap;
            }
            #${TD_TOAST_ID}[data-kind="error"] {
                border-color: rgba(248, 113, 113, 0.45);
            }
        `;
        (doc.head || doc.documentElement)?.appendChild(style);
    }

    function tdShowToast(doc, message, kind = 'ok', durationMs = 3200) {
        if (!doc?.createElement) return;
        tdEnsureStyles(doc);
        let toast = doc.getElementById?.(TD_TOAST_ID);
        if (!toast) {
            toast = doc.createElement('div');
            toast.id = TD_TOAST_ID;
            (doc.body || doc.documentElement)?.appendChild(toast);
        }
        toast.setAttribute?.('data-kind', kind);
        toast.textContent = message;
        clearTimeout(toast.__supratubeHideTimer);
        if (durationMs > 0) {
            toast.__supratubeHideTimer = setTimeout(() => {
                try { toast.remove?.(); } catch {}
            }, durationMs);
        }
    }

    function tdBuildMenuIcon(doc, primaryUrl, fallbackUrl) {
        const wrap = doc.createElement('span');
        wrap.className = 'supratube-td-icon';
        wrap.setAttribute('aria-hidden', 'true');
        const img = doc.createElement('img');
        img.className = 'supratube-td-icon-img';
        img.src = primaryUrl;
        img.setAttribute('src', primaryUrl);
        img.setAttribute('width', '22');
        img.setAttribute('height', '22');
        img.setAttribute('alt', '');
        img.setAttribute('aria-hidden', 'true');
        img.setAttribute('decoding', 'async');
        img.setAttribute('referrerpolicy', 'no-referrer');
        let usedFallback = false;
        img.addEventListener?.('error', () => {
            if (usedFallback) return;
            usedFallback = true;
            img.src = fallbackUrl;
            img.setAttribute('src', fallbackUrl);
        });
        wrap.appendChild(img);
        return wrap;
    }

    function tdBuildDownloadIcon(doc) {
        return tdBuildMenuIcon(doc, TD_HEROICON_SVG_URL, TD_HEROICON_FALLBACK_URL);
    }

    /** Build ordered max-res thumbnail candidates for Watch and Shorts videos. */
    function buildThumbnailCandidates(videoId, { isShorts = false, playerResponse = null } = {}) {
        const vid = String(videoId || '').trim();
        if (!vid) return [];

        const prThumbs = Array.isArray(playerResponse?.videoDetails?.thumbnail?.thumbnails)
            ? playerResponse.videoDetails.thumbnail.thumbnails
            : [];
        const highResPlayerUrls = prThumbs
            .filter(t => {
                const u = String(t?.url || '');
                if (!u.startsWith('https://')) return false;
                const w = Number(t?.width) || 0;
                const h = Number(t?.height) || 0;
                return w >= 1280 || h >= 720 || /_custom_/i.test(u);
            })
            .sort((a, b) => ((Number(b?.width) || 0) * (Number(b?.height) || 0)) - ((Number(a?.width) || 0) * (Number(a?.height) || 0)))
            .map(t => String(t.url));

        const base = `https://i.ytimg.com/vi/${vid}`;
        const webpBase = `https://i.ytimg.com/vi_webp/${vid}`;
        const cascade = isShorts
            ? [
                ...highResPlayerUrls,
                `${base}/oardefault.jpg`,
                `${base}/maxresdefault.jpg`,
                `${base}/oar2.jpg`,
                `${webpBase}/maxresdefault.webp`,
                `${base}/hq720.jpg`,
                `${base}/sddefault.jpg`,
                `${base}/hqdefault.jpg`
            ]
            : [
                ...highResPlayerUrls,
                `${base}/maxresdefault.jpg`,
                `${webpBase}/maxresdefault.webp`,
                `${base}/hq720.jpg`,
                `${base}/sddefault.jpg`,
                `${base}/hqdefault.jpg`,
                `${base}/mqdefault.jpg`
            ];

        return Array.from(new Set(cascade.filter(Boolean)));
    }

    function tdProbeImageUrl(url, win, timeoutMs = 3500) {
        const ImageCtor = win?.Image || (typeof Image === 'function' ? Image : null);
        if (typeof ImageCtor !== 'function') {
            return Promise.resolve({ ok: false, width: 0, height: 0 });
        }
        return new Promise(resolve => {
            let done = false;
            const img = new ImageCtor();
            const finish = res => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                img.onload = null;
                img.onerror = null;
                resolve(res);
            };
            const timer = setTimeout(() => finish({ ok: false, width: 0, height: 0 }), timeoutMs);
            if (typeof timer?.unref === 'function') timer.unref();
            img.referrerPolicy = 'no-referrer';
            img.onload = () => {
                const w = Number(img.naturalWidth || img.width || 0);
                const h = Number(img.naturalHeight || img.height || 0);
                finish({ ok: w > 120 && h > 90, width: w, height: h });
            };
            img.onerror = () => finish({ ok: false, width: 0, height: 0 });
            img.src = url;
        });
    }

    /** Resolve highest-available thumbnail URL for a YouTube video, rejecting 120x90 placeholders and 404s. */
    async function resolveMaxResThumbnailUrl({ videoId, isShorts = false, playerResponse = null, win = null, probeImageFn = null } = {}) {
        const vid = String(videoId || '').trim();
        const candidates = buildThumbnailCandidates(vid, { isShorts, playerResponse });
        if (!candidates.length) return null;

        const probe = typeof probeImageFn === 'function' ? probeImageFn : (u => tdProbeImageUrl(u, win));
        for (const url of candidates) {
            try {
                const res = await probe(url);
                const w = Number(res?.width || 0);
                const h = Number(res?.height || 0);
                if (res?.ok && w > 120) {
                    return { url, width: w, height: h, fallback: false };
                }
            } catch {}
        }

        return {
            url: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            width: 480,
            height: 360,
            fallback: true
        };
    }

    function tdOpenUrlInNewTab(win, doc, url) {
        if (!url) return false;
        try {
            const opened = win?.open?.(url, '_blank', 'noopener,noreferrer');
            if (opened) return true;
        } catch {}
        if (!doc?.createElement) return false;
        const a = doc.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        if (a.style) a.style.display = 'none';
        a.setAttribute?.('href', url);
        a.setAttribute?.('target', '_blank');
        a.setAttribute?.('rel', 'noopener noreferrer');
        (doc.body || doc.documentElement)?.appendChild?.(a);
        try { a.click?.(); } catch {}
        try { a.remove?.(); } catch {}
        return true;
    }

    function tdIsDarkTheme(doc, sibColor) {
        const m = String(sibColor || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (m) {
            const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
            return lum > 128;
        }
        return Boolean(
            doc?.documentElement?.hasAttribute?.('dark') ||
            doc?.documentElement?.hasAttribute?.('darker-dark-theme')
        );
    }

    function tdIsDropdownVisible(dropdown, win) {
        if (!dropdown) return false;
        if (dropdown.getAttribute?.('aria-hidden') === 'true') return false;
        if (dropdown.style?.display === 'none' || dropdown.style?.visibility === 'hidden') return false;
        if (typeof win?.getComputedStyle === 'function') {
            const cs = win.getComputedStyle(dropdown);
            if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        }
        return (dropdown.offsetWidth === undefined || dropdown.offsetWidth > 0) &&
            (dropdown.offsetHeight === undefined || dropdown.offsetHeight > 0);
    }

    function tdIsShortsSubmenu(sheet, listEl) {
        const header = sheet?.querySelector?.('.ytContextualSheetLayoutHeaderContainer');
        if (header) {
            const hdrText = String(header.textContent || '').trim();
            if (hdrText.length > 0 || Boolean(header.querySelector?.('h2, yt-panel-header-view-model'))) {
                return true;
            }
        }
        const items = listEl?.querySelectorAll?.('yt-list-item-view-model') || [];
        for (let i = 0; i < items.length; i++) {
            if (
                items[i].getAttribute?.(TD_ITEM_ATTR) === '1' ||
                items[i].getAttribute?.(TD_IA_ITEM_ATTR) === '1' ||
                items[i].getAttribute?.(TD_IA_DOWNLOAD_ATTR) === '1' ||
                items[i].getAttribute?.(TD_THUMB_ATTR) === '1'
            ) continue;
            const role = items[i].getAttribute?.('role');
            if (role === 'menuitemradio' || items[i].getAttribute?.('aria-checked') === 'true') return true;
            const txt = String(items[i].textContent || '').trim();
            if (/^(?:0\.\d+|1\.\d+|2(?:\.0+)?|normal)$/i.test(txt)) return true;
        }
        return false;
    }

    function tdIdentifyMenuTarget(dropdown, win, lastTrigger) {
        const shortsMode = isShortsUrl(win?.location?.pathname || '');
        const sheet = dropdown.querySelector?.('yt-sheet-view-model');
        const sheetList = sheet?.querySelector?.('yt-list-view-model[role="menu"], yt-list-view-model');

        if (shortsMode && sheet && sheetList) {
            if (tdIsShortsSubmenu(sheet, sheetList)) {
                return { ok: false, staleItemContainer: sheetList };
            }
            const pos = dropdown.positionTarget;
            if (pos?.closest?.(TD_FORBIDDEN_CONTAINER_SEL)) return { ok: false };
            const items = sheetList.querySelectorAll?.('yt-list-item-view-model') || [];
            const hasRootAction = Array.from(items).some(el => TD_ROOT_SHORTS_MENU_RE.test(String(el.textContent || '')));
            const fromShortsTrigger = Boolean(pos?.closest?.('ytd-reel-video-renderer, ytd-shorts')) ||
                (lastTrigger?.kind === 'shorts' && Date.now() - lastTrigger.ts < 2500);
            if (!hasRootAction && !fromShortsTrigger) return { ok: false };
            return { ok: true, kind: 'shorts', popup: sheet, listEl: sheetList };
        }

        const menuPopup = dropdown.querySelector?.('ytd-menu-popup-renderer');
        const listbox = menuPopup?.querySelector?.('tp-yt-paper-listbox#items, tp-yt-paper-listbox');
        const watchList = listbox || (sheet && sheetList ? sheetList : null);
        const popupWrapper = menuPopup || sheet;
        if (!watchList || !popupWrapper) return { ok: false };

        const pos = dropdown.positionTarget;
        if (pos) {
            if (pos.closest?.(TD_FORBIDDEN_CONTAINER_SEL)) return { ok: false };
            if (pos.closest?.('ytd-watch-metadata, ytd-video-primary-info-renderer')) {
                return { ok: true, kind: 'watch', popup: popupWrapper, listEl: watchList };
            }
            return { ok: false };
        }

        const recentWatch = lastTrigger?.kind === 'watch' && Date.now() - lastTrigger.ts < 2500;
        const itemTexts = Array.from(watchList.children || []).map(el => String(el.textContent || ''));
        const hasWatchAction = itemTexts.some(t => TD_WATCH_MENU_RE.test(t));
        if (recentWatch || (!shortsMode && hasWatchAction && lastTrigger?.kind !== 'other')) {
            return { ok: true, kind: 'watch', popup: popupWrapper, listEl: watchList };
        }
        return { ok: false };
    }

    function tdExpandPopupBounds(popup, win) {
        if (!popup?.style) return;
        const rect = popup.getBoundingClientRect?.() || {};
        const maxAvailW = Math.max(250, (win?.innerWidth || 1280) - 24);
        const maxAvailH = Math.max(220, (win?.innerHeight || 900) - Math.max(0, Number(rect.top) || 0) - 16);

        const curMaxW = parseFloat(popup.style.maxWidth);
        if (Number.isFinite(curMaxW) && curMaxW > 0 && curMaxW < 280) {
            const nextW = `${Math.min(maxAvailW, 290)}px`;
            if (popup.dataset) {
                if (!Object.prototype.hasOwnProperty.call(popup.dataset, 'supratubeOrigMaxW')) {
                    popup.dataset.supratubeOrigMaxW = popup.style.maxWidth;
                }
                popup.dataset.supratubeSetMaxW = nextW;
            }
            popup.style.maxWidth = nextW;
        }
        const curMaxH = parseFloat(popup.style.maxHeight);
        if (Number.isFinite(curMaxH) && curMaxH > 0) {
            const nextH = `${Math.min(maxAvailH, curMaxH + 144)}px`;
            if (popup.dataset) {
                if (!Object.prototype.hasOwnProperty.call(popup.dataset, 'supratubeOrigMaxH')) {
                    popup.dataset.supratubeOrigMaxH = popup.style.maxHeight;
                }
                popup.dataset.supratubeSetMaxH = nextH;
            }
            popup.style.maxHeight = nextH;
        }
    }

    function tdRestorePopupBounds(popup) {
        if (!popup?.style || !popup.dataset) return;
        if (Object.prototype.hasOwnProperty.call(popup.dataset, 'supratubeOrigMaxW')) {
            if (popup.style.maxWidth === popup.dataset.supratubeSetMaxW) {
                popup.style.maxWidth = popup.dataset.supratubeOrigMaxW;
            }
            delete popup.dataset.supratubeOrigMaxW;
            delete popup.dataset.supratubeSetMaxW;
        }
        if (Object.prototype.hasOwnProperty.call(popup.dataset, 'supratubeOrigMaxH')) {
            if (popup.style.maxHeight === popup.dataset.supratubeSetMaxH) {
                popup.style.maxHeight = popup.dataset.supratubeOrigMaxH;
            }
            delete popup.dataset.supratubeOrigMaxH;
            delete popup.dataset.supratubeSetMaxH;
        }
    }

    function tdFindInsertionRef(listEl, kind) {
        const kids = Array.from(listEl?.children || []);
        if (kind === 'shorts') {
            for (let i = 0; i < kids.length; i++) {
                const txt = String(kids[i].textContent || '');
                if (/subt[ií]tulos|captions|subtitles/i.test(txt)) {
                    return kids[i + 1] || null;
                }
            }
            for (let i = 0; i < kids.length; i++) {
                const txt = String(kids[i].textContent || '');
                if (/descripci[oó]n|description/i.test(txt)) {
                    return kids[i + 1] || null;
                }
            }
        }
        for (let i = 0; i < kids.length; i++) {
            const txt = String(kids[i].textContent || '');
            if (/denunciar|report|no me interesa|not interested/i.test(txt)) {
                return kids[i];
            }
        }
        return null;
    }

    function tdBuildMenuBtnBase(doc, kind, attrName, siblingHeight, siblingColor, isDark) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = `supratube-td-menuitem supratube-td-${kind === 'watch' ? 'watch' : 'shorts'}${isDark ? ' supratube-td-dark' : ''}`;
        btn.setAttribute('role', 'menuitem');
        btn.setAttribute(attrName, '1');
        if (siblingHeight >= 34 && siblingHeight <= 56) {
            btn.style.minHeight = `${siblingHeight}px`;
        }
        if (siblingColor && !/rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/i.test(siblingColor)) {
            btn.style.color = siblingColor;
        }
        return btn;
    }

    function tdRenderIaMenuSvg(iconWrap, doc, active) {
        if (!iconWrap || !doc) return;
        iconWrap.replaceChildren?.();
        const svg = createSvgNode(doc, 'svg', {
            fill: 'none',
            viewBox: '0 0 24 24',
            width: 22,
            height: 22,
            'aria-hidden': 'true'
        });
        if (active) {
            svg.appendChild?.(createSvgNode(doc, 'path', {
                d: IA_FILLED_CUTOUT_PATH,
                fill: 'currentColor',
                'fill-rule': 'evenodd',
                'clip-rule': 'evenodd'
            }));
        } else {
            svg.appendChild?.(createSvgNode(doc, 'path', {
                d: IA_OUTLINE_BOX_PATH,
                fill: 'none',
                stroke: 'currentColor',
                'stroke-width': '1.8'
            }));
            svg.appendChild?.(createSvgNode(doc, 'path', {
                d: IA_GLYPHS_PATH,
                fill: 'currentColor',
                'fill-rule': 'evenodd',
                'clip-rule': 'evenodd'
            }));
        }
        iconWrap.appendChild?.(svg);
    }

    function tdUpdateIaMenuItemState(doc, btn, iconWrap, sublabelEl, active) {
        btn?.setAttribute?.('aria-pressed', active ? 'true' : 'false');
        btn?.setAttribute?.('data-active', active ? '1' : '0');
        if (sublabelEl) sublabelEl.textContent = active ? 'Activado' : '';
        tdRenderIaMenuSvg(iconWrap, doc, Boolean(active));
    }

    function tdResolveAiMetaFast(vid, titleHint, dateHint, doc, win, requestFn) {
        const domInfo = tdFindDomTitleAndDate(doc, win, vid);
        let title = String(titleHint || '').trim();
        let publishDate = /^(\d{4}-\d{2}-\d{2})/.test(String(dateHint || '')) && dateHint !== '0000-00-00'
            ? dateHint.slice(0, 10)
            : domInfo.publishDate;

        const absorb = pr => {
            if (!pr || (pr.videoDetails?.videoId && pr.videoDetails.videoId !== vid)) return;
            if (!title && pr.videoDetails?.title) title = String(pr.videoDetails.title).replace(/\s+/g, ' ').trim();
            if (publishDate === '0000-00-00') {
                const pd = tdExtractPublishDateFromPr(pr);
                if (pd !== '0000-00-00') publishDate = pd;
            }
        };

        const player = selectActivePlayer(doc, win?.location?.pathname || '', vid);
        try { absorb(player?.getPlayerResponse?.()); } catch {}
        try { absorb(win?.ytInitialPlayerResponse); } catch {}
        if (!title) title = domInfo.title;

        if (title && publishDate !== '0000-00-00') {
            return Promise.resolve({ title, publishDate, player });
        }

        const cfg = tdGetYtCfg(win);
        return tdPostInnertubeJson({
            endpoint: 'player',
            payload: {
                context: {
                    client: {
                        clientName: 'WEB',
                        clientVersion: cfg.clientVersion,
                        hl: cfg.hl,
                        gl: cfg.gl,
                        ...(cfg.visitorData ? { visitorData: cfg.visitorData } : {})
                    }
                },
                videoId: vid,
                contentCheckOk: true,
                racyCheckOk: true
            },
            headers: {
                'X-YouTube-Client-Name': '1',
                'X-YouTube-Client-Version': String(cfg.clientVersion)
            },
            anonymous: false,
            win,
            requestFn,
            timeout: 4500
        }).then(res => {
            absorb(res?.data);
            return { title: title || vid, publishDate: publishDate || '0000-00-00', player };
        }).catch(() => ({ title: title || vid, publishDate: publishDate || '0000-00-00', player }));
    }

    /** Generate (or export cached) full AI transcript using the currently selected local ASR engine. */
    async function extractAiVideoTranscript({
        videoId,
        userLang = 'es',
        asrEngine = '',
        aiAudioLang = '',
        aiTranslate = undefined,
        aiTranslateLang = '',
        titleHint = '',
        dateHint = '0000-00-00',
        doc = typeof document !== 'undefined' ? document : null,
        win = typeof window !== 'undefined' ? window : null,
        requestFn = gmRequest,
        onProgress = null
    } = {}) {
        const vid = String(videoId || getVideoId(win?.location?.href || '') || '').trim();
        if (!vid) {
            const err = new Error('No se detectó el ID del video');
            err.noAudio = true;
            throw err;
        }

        const transPrefs = resolveAiTranslatePrefs(doc, { aiTranslate, aiTranslateLang, userLang });
        const baseUser = transPrefs.targetLang;
        const engine = resolveAsrEngineChoice(asrEngine || readPreferredAsrEngine(doc, userLang), userLang);
        const modelLabel = formatAsrEngineLabel(engine);
        const audioLang = (aiAudioLang || readPreferredAiAudioLang(doc) || 'auto');
        const srtKey = `${vid}:${transPrefs.cacheTag}:${engine}:${audioLang}`;
        const ctrl = getFallbackCtrl(win);

        const metaInfo = await tdResolveAiMetaFast(vid, titleHint, dateHint, doc, win, requestFn);
        const title = metaInfo.title || vid;
        const publishDate = metaInfo.publishDate || '0000-00-00';
        const player = metaInfo.player || selectActivePlayer(doc, win?.location?.pathname || '', vid);
        const video = resolveActiveVideoElement(player, doc);
        const durationSec = resolveVideoDurationSec(player, video, win);

        let track = ctrl.aiSrtByVid.get(srtKey);
        if (!track) {
            track = { cues: [], doneRanges: [] };
            setBoundedCache(ctrl.aiSrtByVid, srtKey, track, 10);
        }

        const formatResult = ({ workerCount = 0, chunkCount = 1, fromCache = false } = {}) => {
            const text = buildTranscriptTxt(track.cues, {
                title,
                videoId: vid,
                blockSize: TD_BLOCK_SIZE
            });
            if (!text.trim()) {
                const err = new Error('La IA no detectó voz hablada para transcribir en este video');
                err.noCaptions = true;
                throw err;
            }
            return {
                videoId: vid,
                title,
                publishDate,
                lang: baseUser,
                engine,
                modelLabel,
                cueCount: track.cues.length,
                workerCount,
                chunkCount,
                fromCache,
                filename: sanitizeTranscriptFilename(`${title} (IA)`, publishDate),
                text
            };
        };

        const coveredNow = computeCoveredSeconds(track.doneRanges, durationSec);
        const tap = win?.__supratubeAudioTap;
        const tapSegs = tap?.getSegments?.(vid, video) || [];
        const hasUncoveredTap = tapSegs.some(seg => !track.doneRanges.some(r => r.start <= seg.startSec + 0.25 && r.end >= seg.endSec - 0.25));
        if (
            track.cues.length > 0 &&
            (
                (durationSec > 0 && coveredNow >= durationSec * 0.92) ||
                (durationSec <= 0 && track.doneRanges.length > 0 && !hasUncoveredTap)
            )
        ) {
            return formatResult({ workerCount: 0, chunkCount: 1, fromCache: true });
        }

        const torrentManifest = await resolveTorrentAudioManifest({ videoId: vid, player, doc, win, requestFn }).catch(() => null);
        const sourceSegs =
            (torrentManifest?.mode === 'sidx' && torrentManifest.fragments?.length)
                ? torrentManifest.fragments
                : (torrentManifest?.mode === 'pcm16' && torrentManifest.windows?.length
                    ? torrentManifest.windows
                    : tapSegs);

        if (!sourceSegs.length) {
            if (track.cues.length > 0) {
                return formatResult({ workerCount: 0, chunkCount: 1, fromCache: true });
            }
            const err = new Error('No se pudo obtener el audio del video. Reproduce unos segundos o activa Subtítulos IA primero.');
            err.noAudio = true;
            throw err;
        }

        const maxSegEnd = sourceSegs.reduce((m, s) => Math.max(m, Number(s.endSec) || 0), 0);
        const effectiveDur = Math.max(durationSec, torrentManifest?.durationSec || 0, maxSegEnd);
        const allCovered = sourceSegs.every(s => track.doneRanges.some(r => r.start <= s.startSec + 0.25 && r.end >= s.endSec - 0.25));
        if (allCovered && track.cues.length > 0) {
            return formatResult({ workerCount: 0, chunkCount: 1, fromCache: true });
        }

        if (doc?.documentElement?.dataset?.supratubeWhisperBridge !== '1') {
            throw new Error('Puente de transcripción IA no disponible en esta pestaña');
        }

        const WORKER_COUNT = 2;
        const spokenLang = inferVideoSpokenLang(player, doc, win, '', audioLang);

        const hadLiveOverlay = ctrl.whisperVid === vid && ctrl.activeVid === vid && ctrl.manualOverlayActive;
        const keepSameWhisper = hadLiveOverlay || ctrl.bgPreVid === vid || ctrl.whisperVid === vid;
        if (typeof ctrl.stopBgPretranscribe === 'function') {
            try { ctrl.stopBgPretranscribe({ keepWhisper: keepSameWhisper }); } catch {}
            ctrl.stopBgPretranscribe = null;
        }
        if (typeof ctrl.stopPretranscribe === 'function') {
            try { ctrl.stopPretranscribe(); } catch {}
            ctrl.stopPretranscribe = null;
        }
        if (!keepSameWhisper && typeof ctrl.stopWhisper === 'function') {
            try { ctrl.stopWhisper(); } catch {}
            ctrl.stopWhisper = null;
        } else {
            ctrl.stopWhisper = null;
        }
        if (typeof ctrl.stopInPageStt === 'function') {
            try { ctrl.stopInPageStt(); } catch {}
            ctrl.stopInPageStt = null;
        }

        ctrl.iaDownloadInFlightVid = vid;
        try {
            await new Promise((resolve, reject) => {
                let settled = false;
                let bridgeReady = false;
                let modelReadyReached = false;
                let recoveryAttempts = 0;
                const pumpingByWorker = Array.from({ length: WORKER_COUNT }, () => false);
                const inflightByWorker = Array.from({ length: WORKER_COUNT }, () => null);
                const workerWatchdogs = Array.from({ length: WORKER_COUNT }, () => null);
                const pendingSubWindowsByWorker = Array.from({ length: WORKER_COUNT }, () => []);
                const inflightSegSeqs = new Set();
                const retriedSegIds = new Set();
                const sharedDecodedTails = [];
                const decodeCtxHolder = { ctx: null };
                let ackTimer = null;
                let idleTimer = null;

                const clearWorkerWatchdog = wIdx => {
                    if (workerWatchdogs[wIdx]) {
                        clearTimeout(workerWatchdogs[wIdx]);
                        workerWatchdogs[wIdx] = null;
                    }
                };

                const finish = err => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(ackTimer);
                    clearTimeout(idleTimer);
                    for (let w = 0; w < WORKER_COUNT; w++) clearWorkerWatchdog(w);
                    win?.removeEventListener?.('supratube-whisper-evt', onEvt);
                    if (decodeCtxHolder.ctx && typeof decodeCtxHolder.ctx.close === 'function') {
                        try { decodeCtxHolder.ctx.close(); } catch {}
                        decodeCtxHolder.ctx = null;
                    }
                    if (!hadLiveOverlay) {
                        dispatchWhisperCmd(win, { action: 'stop', videoId: vid });
                    }
                    if (err) reject(err);
                    else resolve();
                };

                const armIdle = (isReady = modelReadyReached) => {
                    clearTimeout(idleTimer);
                    const timeoutMs = isReady ? 120000 : 300000;
                    idleTimer = setTimeout(() => {
                        finish(new Error('Tiempo agotado esperando la transcripción IA'));
                    }, timeoutMs);
                    if (typeof idleTimer?.unref === 'function') idleTimer.unref();
                };

                const sendStartCmd = () => {
                    dispatchWhisperCmd(win, {
                        action: 'start',
                        videoId: vid,
                        targetLang: `-${baseUser}`,
                        spokenLang,
                        asrEngine: engine,
                        aiAudioLang: audioLang,
                        manualForce: true,
                        pretranscribeOnly: true,
                        forceInit: true,
                        workerCount: WORKER_COUNT
                    });
                };

                const armWorkerWatchdog = wIdx => {
                    clearWorkerWatchdog(wIdx);
                    if (!modelReadyReached || settled) return;
                    const job = inflightByWorker[wIdx];
                    if (!job) return;
                    workerWatchdogs[wIdx] = setTimeout(() => {
                        workerWatchdogs[wIdx] = null;
                        if (settled || inflightByWorker[wIdx] !== job) return;
                        inflightByWorker[wIdx] = null;
                        const sId = job.segId || `${wIdx}:${job.startSec}`;
                        if (!retriedSegIds.has(sId)) {
                            retriedSegIds.add(sId);
                            pendingSubWindowsByWorker[wIdx].unshift(job);
                        } else {
                            const sVal = Number(job.validStartSec ?? job.startSec) || 0;
                            const eVal = Number(job.validEndSec ?? job.endSec) || sVal;
                            if (eVal > sVal) track.doneRanges.push({ start: sVal, end: eVal });
                            if (job.seq != null && !pendingSubWindowsByWorker[wIdx].some(j => j.seq === job.seq)) {
                                inflightSegSeqs.delete(job.seq);
                            }
                        }
                        pumpAllWorkers();
                    }, 45000);
                    if (typeof workerWatchdogs[wIdx]?.unref === 'function') workerWatchdogs[wIdx].unref();
                };

                const dispatchJob = (workerIndex, winJob) => {
                    inflightByWorker[workerIndex] = winJob;
                    armWorkerWatchdog(workerIndex);
                    dispatchWhisperCmd(win, { action: 'transcribe_segment', videoId: vid, workerIndex, ...winJob });
                };

                const checkIfDone = () => {
                    const anyActive =
                        pumpingByWorker.some(Boolean) ||
                        inflightByWorker.some(Boolean) ||
                        pendingSubWindowsByWorker.some(q => q.length > 0);
                    if (anyActive) return;
                    const check = partitionSegmentsForParallelWorkers(sourceSegs, track.doneRanges, 0, inflightSegSeqs, {
                        workerCount: WORKER_COUNT,
                        includePast: true
                    });
                    if (check.workerNexts.every(x => !x)) {
                        finish(null);
                    }
                };

                const pumpWorker = async workerIndex => {
                    if (settled || !bridgeReady || pumpingByWorker[workerIndex] || inflightByWorker[workerIndex]) return;
                    const queue = pendingSubWindowsByWorker[workerIndex];
                    if (queue.length > 0) {
                        dispatchJob(workerIndex, queue.shift());
                        return;
                    }
                    const part = partitionSegmentsForParallelWorkers(sourceSegs, track.doneRanges, 0, inflightSegSeqs, {
                        workerCount: WORKER_COUNT,
                        includePast: true
                    });
                    const nextSeg = part.workerNexts[workerIndex] || part.workerNexts[0];
                    if (!nextSeg) {
                        checkIfDone();
                        return;
                    }

                    if (nextSeg.isDirectPcm) {
                        if (!nextSeg.pcm16Slice || nextSeg.pcm16Slice.length < 256) {
                            track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
                            void pumpWorker(workerIndex);
                            return;
                        }
                        if (nextSeg.seq != null) inflightSegSeqs.add(nextSeg.seq);
                        dispatchJob(workerIndex, buildDirectWindowJob(nextSeg));
                        return;
                    }

                    pumpingByWorker[workerIndex] = true;
                    if (nextSeg.seq != null) inflightSegSeqs.add(nextSeg.seq);
                    try {
                        const mono16k = await materializeSegmentTo16kPcm(nextSeg, decodeCtxHolder, win, requestFn);
                        if (settled) return;
                        const durSec = mono16k.length / 16000;
                        if (mono16k.length < 256 || durSec <= 0.05) {
                            track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
                            if (nextSeg.seq != null) inflightSegSeqs.delete(nextSeg.seq);
                        } else {
                            enqueueDecodedMseSubWindows(mono16k, nextSeg, sharedDecodedTails, queue);
                            if (!queue.length && nextSeg.seq != null) {
                                track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
                                inflightSegSeqs.delete(nextSeg.seq);
                            }
                        }
                    } catch {
                        track.doneRanges.push({ start: nextSeg.startSec, end: nextSeg.endSec });
                        if (nextSeg.seq != null) inflightSegSeqs.delete(nextSeg.seq);
                    } finally {
                        pumpingByWorker[workerIndex] = false;
                    }

                    if (!settled && queue.length > 0 && !inflightByWorker[workerIndex]) {
                        dispatchJob(workerIndex, queue.shift());
                    } else if (!settled && !inflightByWorker[workerIndex]) {
                        void pumpWorker(workerIndex);
                    }
                };

                const pumpAllWorkers = () => {
                    for (let w = 0; w < WORKER_COUNT; w++) {
                        void pumpWorker(w);
                    }
                    checkIfDone();
                };

                const emitRealProgress = () => {
                    const cov = computeCoveredSeconds(track.doneRanges, effectiveDur);
                    const rawPct = Math.round((cov / Math.max(1, effectiveDur)) * 100);
                    const pct = modelReadyReached || cov > 0 ? Math.min(99, Math.max(0, rawPct)) : 0;
                    if (!modelReadyReached && cov <= 0) {
                        onProgress?.({
                            phase: 'loading_model',
                            pct: 0,
                            workerCount: WORKER_COUNT,
                            chunkCount: sourceSegs.length,
                            engine,
                            modelLabel
                        });
                        return;
                    }
                    onProgress?.({
                        phase: 'transcribing',
                        pct,
                        workerCount: WORKER_COUNT,
                        chunkCount: sourceSegs.length,
                        engine,
                        modelLabel
                    });
                };

                const onEvt = ev => {
                    const d = ev?.detail;
                    if (settled || !d || typeof d !== 'object') return;
                    if (d.videoId && d.videoId !== vid) return;

                    if (d.kind === 'ack' || d.kind === 'ready' || d.kind === 'lang_detected') {
                        clearTimeout(ackTimer);
                        ackTimer = null;
                        bridgeReady = true;
                        if (d.kind === 'ready') {
                            modelReadyReached = true;
                            for (let w = 0; w < WORKER_COUNT; w++) armWorkerWatchdog(w);
                        }
                        armIdle(modelReadyReached);
                        emitRealProgress();
                        pumpAllWorkers();
                        return;
                    }
                    if (d.kind === 'progress') {
                        armIdle(modelReadyReached);
                        onProgress?.({
                            phase: d.phase === 'compiling' ? 'compiling_model' : 'loading_model',
                            pct: Math.min(99, Number(d.pct) || 0),
                            workerCount: WORKER_COUNT,
                            chunkCount: sourceSegs.length,
                            engine,
                            modelLabel
                        });
                        return;
                    }
                    if (d.kind === 'segment_rejected') {
                        let wIdx = d.segId ? inflightByWorker.findIndex(j => j && j.segId === d.segId) : -1;
                        if (wIdx < 0 && Number.isInteger(d.workerIndex) && d.workerIndex >= 0 && d.workerIndex < WORKER_COUNT) {
                            wIdx = d.workerIndex;
                        }
                        const rejectedJob = wIdx >= 0 ? inflightByWorker[wIdx] : null;
                        if (wIdx >= 0) {
                            clearWorkerWatchdog(wIdx);
                            inflightByWorker[wIdx] = null;
                            if (rejectedJob) pendingSubWindowsByWorker[wIdx].unshift(rejectedJob);
                        }
                        if (recoveryAttempts < 2) {
                            recoveryAttempts++;
                            bridgeReady = false;
                            armIdle(modelReadyReached);
                            sendStartCmd();
                        } else {
                            finish(new Error(d.error || 'Sesión de transcripción IA interrumpida'));
                        }
                        return;
                    }
                    if (d.kind === 'srt_segment') {
                        clearTimeout(ackTimer);
                        ackTimer = null;
                        modelReadyReached = true;
                        armIdle(true);
                        if (d.partial) {
                            return;
                        }
                        const vStart = Number(d.validStartSec ?? d.startSec) || 0;
                        const vEnd = Number(d.validEndSec ?? d.endSec) || vStart;
                        track.cues = mergeSrtSegmentCues(track.cues, vStart, vEnd, d.cues || []);
                        if (vEnd > vStart) track.doneRanges.push({ start: vStart, end: vEnd });

                        let wIdx = d.segId ? inflightByWorker.findIndex(j => j && j.segId === d.segId) : -1;
                        if (wIdx < 0 && !d.segId && Number.isInteger(d.workerIndex) && d.workerIndex >= 0 && d.workerIndex < WORKER_COUNT) {
                            wIdx = d.workerIndex;
                        }
                        const finishedJob = wIdx >= 0 ? inflightByWorker[wIdx] : null;
                        if (wIdx >= 0) {
                            clearWorkerWatchdog(wIdx);
                            inflightByWorker[wIdx] = null;
                        }
                        if (finishedJob?.seq != null) {
                            const stillQueued = wIdx >= 0 && pendingSubWindowsByWorker[wIdx].some(j => j.seq === finishedJob.seq);
                            if (!stillQueued) inflightSegSeqs.delete(finishedJob.seq);
                        }

                        if (hadLiveOverlay) {
                            ctrl.hasReceivedWhisperCaption = track.cues.length > 0;
                            ctrl.tickFallbackLoop?.();
                        }

                        emitRealProgress();
                        pumpAllWorkers();
                        return;
                    }
                    if (d.kind === 'error') {
                        finish(new Error(d.error || 'Error durante la transcripción IA'));
                    }
                };

                win?.addEventListener?.('supratube-whisper-evt', onEvt);
                ackTimer = setTimeout(() => {
                    ackTimer = null;
                    if (!settled && !bridgeReady) {
                        finish(new Error('El motor de IA no respondió al iniciar'));
                    }
                }, 15000);
                if (typeof ackTimer?.unref === 'function') ackTimer.unref();
                armIdle(false);

                onProgress?.({ phase: 'starting', pct: 0, workerCount: WORKER_COUNT, chunkCount: sourceSegs.length, engine, modelLabel });
                sendStartCmd();
            });
        } finally {
            if (ctrl.iaDownloadInFlightVid === vid) ctrl.iaDownloadInFlightVid = null;
            if (hadLiveOverlay && player) {
                startManualAiCaptions({
                    player,
                    videoId: vid,
                    userLang: baseUser,
                    asrEngine: engine,
                    aiAudioLang: audioLang,
                    doc,
                    win,
                    requestFn
                });
            }
        }

        return formatResult({ workerCount: WORKER_COUNT, chunkCount: 1, fromCache: false });
    }

    function tdBuildMenuActionItem(doc, kind, attrName, primaryIconUrl, fallbackIconUrl, defaultLabel, siblingHeight, siblingColor, isDark, onActivate) {
        const btn = tdBuildMenuBtnBase(doc, kind, attrName, siblingHeight, siblingColor, isDark);
        const icon = tdBuildMenuIcon(doc, primaryIconUrl, fallbackIconUrl);
        const label = doc.createElement('span');
        label.className = 'supratube-td-label';
        label.textContent = defaultLabel;

        btn.appendChild(icon);
        btn.appendChild(label);
        btn.addEventListener('click', ev => {
            ev.preventDefault?.();
            ev.stopPropagation?.();
            onActivate(btn, label);
        });
        return btn;
    }

    function tdCreateMenuItem(doc, kind, siblingHeight, siblingColor, isDark, onActivate) {
        return tdBuildMenuActionItem(doc, kind, TD_ITEM_ATTR, TD_HEROICON_SVG_URL, TD_HEROICON_FALLBACK_URL, 'Descargar transcripción', siblingHeight, siblingColor, isDark, onActivate);
    }

    function tdCreateIaDownloadMenuItem(doc, kind, siblingHeight, siblingColor, isDark, busyText, onActivate) {
        const btn = tdBuildMenuActionItem(doc, kind, TD_IA_DOWNLOAD_ATTR, TD_HEROICON_SVG_URL, TD_HEROICON_FALLBACK_URL, busyText || 'Descargar transcripción IA', siblingHeight, siblingColor, isDark, onActivate);
        if (busyText) btn.setAttribute('data-busy', '1');
        return btn;
    }

    function tdCreateThumbMenuItem(doc, kind, siblingHeight, siblingColor, isDark, onActivate) {
        return tdBuildMenuActionItem(doc, kind, TD_THUMB_ATTR, TD_THUMB_ICON_SVG_URL, TD_THUMB_ICON_FALLBACK_URL, 'Ver miniatura HD', siblingHeight, siblingColor, isDark, onActivate);
    }

    function tdCreateIaMenuItem(doc, kind, siblingHeight, siblingColor, isDark, active, onActivate) {
        const btn = tdBuildMenuBtnBase(doc, kind, TD_IA_ITEM_ATTR, siblingHeight, siblingColor, isDark);
        const iconWrap = doc.createElement('span');
        iconWrap.className = 'supratube-td-icon';
        iconWrap.setAttribute('aria-hidden', 'true');
        const label = doc.createElement('span');
        label.className = 'supratube-td-label';
        label.textContent = 'Subtítulos IA';
        const sublabel = doc.createElement('span');
        sublabel.className = 'supratube-td-sublabel';

        tdUpdateIaMenuItemState(doc, btn, iconWrap, sublabel, active);
        btn.appendChild(iconWrap);
        btn.appendChild(label);
        btn.appendChild(sublabel);
        btn.addEventListener('click', ev => {
            ev.preventDefault?.();
            ev.stopPropagation?.();
            onActivate(btn, iconWrap, sublabel);
        });
        return btn;
    }

    /** Create lifecycle controller that injects Descargar transcripción, Subtítulos IA, and Descargar transcripción IA into Shorts and /watch 3-dots menus. */
    function createTranscriptDownloadController({
        doc = typeof document !== 'undefined' ? document : null,
        win = typeof window !== 'undefined' ? window : null,
        getUserLang = () => 'es',
        getAsrEngine = null,
        getAiAudioLang = null,
        getAiTranslate = null,
        getAiTranslateLang = null,
        requestFn = gmRequest,
        downloadFile = (content, filename) => tdTriggerBlobDownload(doc, content, filename),
        copyText = txt => tdCopyTextToClipboard(win, doc, txt),
        extractorFn = extractVideoTranscript,
        aiExtractorFn = extractAiVideoTranscript,
        probeImageFn = null,
        openUrlFn = null,
        isAiSubtitlesActive = null,
        onToggleAiSubtitles = null
    } = {}) {
        let transcriptEnabled = false;
        let thumbEnabled = false;
        let aiSubtitlesEnabled = false;
        const isAnyEnabled = () => transcriptEnabled || thumbEnabled || aiSubtitlesEnabled;
        let lastTrigger = { kind: '', ts: 0 };
        let observer = null;
        let scanScheduled = false;
        let iaDownloadBusyVid = '';
        let iaDownloadStatus = '';
        const thumbCache = new Map();
        const thumbPending = new Map();

        const getPlayerResponseForVid = vid => {
            if (!vid) return null;
            try {
                const player = selectActivePlayer(doc, win?.location?.pathname || '', vid);
                const pr = player?.getPlayerResponse?.();
                if (pr && (!pr.videoDetails?.videoId || pr.videoDetails.videoId === vid)) return pr;
            } catch {}
            const initPr = win?.ytInitialPlayerResponse;
            if (initPr && (!initPr.videoDetails?.videoId || initPr.videoDetails.videoId === vid)) {
                return initPr;
            }
            return null;
        };

        const prewarmThumbnail = (vid, isShorts) => {
            if (!vid) return Promise.resolve(null);
            const key = `${vid}:${isShorts ? 's' : 'w'}`;
            if (thumbCache.has(key)) return Promise.resolve(thumbCache.get(key));
            if (thumbPending.has(key)) return thumbPending.get(key);
            const p = resolveMaxResThumbnailUrl({
                videoId: vid,
                isShorts,
                playerResponse: getPlayerResponseForVid(vid),
                win,
                probeImageFn
            })
                .then(res => {
                    const url = res?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
                    thumbCache.set(key, url);
                    return url;
                })
                .catch(() => {
                    const fallbackUrl = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
                    thumbCache.set(key, fallbackUrl);
                    return fallbackUrl;
                })
                .finally(() => {
                    thumbPending.delete(key);
                });
            thumbPending.set(key, p);
            return p;
        };

        const openResolvedUrl = url => {
            if (typeof openUrlFn === 'function') {
                return openUrlFn(url, win, doc);
            }
            return tdOpenUrlInNewTab(win, doc, url);
        };

        const checkAiActive = vid => {
            if (typeof isAiSubtitlesActive === 'function') {
                return Boolean(isAiSubtitlesActive(vid));
            }
            const ctrl = getFallbackCtrl(win);
            return Boolean(
                vid && (
                    (ctrl.whisperVid === vid && ctrl.activeVid === vid && ctrl.whisperManualForce) ||
                    (ctrl.manualOverlayActive && ctrl.activeVid === vid)
                )
            );
        };

        const toggleAiSubs = async ({ videoId, userLang }) => {
            if (typeof onToggleAiSubtitles === 'function') {
                return onToggleAiSubtitles({ videoId, userLang, doc, win, requestFn });
            }
            const player = selectActivePlayer(doc, win?.location?.pathname || '', videoId);
            if (!player) return false;
            return startManualAiCaptions({
                player,
                videoId,
                userLang,
                doc,
                win,
                requestFn
            });
        };

        const onDocClickCapture = ev => {
            const target = ev?.target;
            if (!target?.closest) return;
            const watchBtn = target.closest('ytd-menu-renderer.ytd-watch-metadata button, ytd-video-primary-info-renderer ytd-menu-renderer button');
            if (watchBtn) {
                lastTrigger = { kind: 'watch', ts: Date.now() };
                scheduleScan();
                return;
            }
            const forbidden = target.closest(TD_FORBIDDEN_CONTAINER_SEL);
            if (forbidden) {
                lastTrigger = { kind: 'other', ts: Date.now() };
                return;
            }
            const shortsBtn = target.closest('ytd-reel-video-renderer button, ytd-shorts button');
            if (shortsBtn) {
                const al = `${shortsBtn.getAttribute?.('aria-label') || ''} ${shortsBtn.title || ''}`;
                if (/m[aá]s|more|acciones|actions|menu/i.test(al)) {
                    lastTrigger = { kind: 'shorts', ts: Date.now() };
                    scheduleScan();
                }
            }
        };

        const handleActivate = async (btn, labelEl, dropdown) => {
            if (btn.getAttribute('data-busy') === '1') return;
            const vid = getVideoId(win?.location?.href || '');
            if (!vid) {
                tdShowToast(doc, 'No se detectó un video activo', 'error');
                return;
            }

            btn.setAttribute('data-busy', '1');
            labelEl.textContent = 'Extrayendo transcripción...';

            try {
                const result = await extractorFn({
                    videoId: vid,
                    userLang: typeof getUserLang === 'function' ? getUserLang() : 'es',
                    doc,
                    win,
                    requestFn
                });
                downloadFile(result.text, result.filename);
                const copied = await copyText(result.text).catch(() => false);
                labelEl.textContent = copied ? '✓ Descargado y copiado' : '✓ TXT descargado';
                tdShowToast(
                    doc,
                    copied ? '✓ Transcripción descargada y copiada al portapapeles' : '✓ Transcripción descargada en TXT',
                    'ok'
                );
                setTimeout(() => {
                    try { dropdown?.close?.(); } catch {}
                    labelEl.textContent = 'Descargar transcripción';
                    btn.removeAttribute?.('data-busy');
                }, 650);
            } catch (err) {
                const msg = err?.noCaptions
                    ? 'Este video no tiene subtítulos ni transcripción disponible'
                    : (err?.message || 'Error al extraer la transcripción');
                labelEl.textContent = err?.noCaptions ? 'Sin subtítulos disponibles' : 'Error al extraer';
                tdShowToast(doc, msg, 'error', 3800);
                setTimeout(() => {
                    labelEl.textContent = 'Descargar transcripción';
                    btn.removeAttribute?.('data-busy');
                }, 1800);
            }
        };

        const handleIaActivate = async (btn, iconWrap, sublabelEl, dropdown) => {
            const vid = getVideoId(win?.location?.href || '');
            if (!vid) {
                tdShowToast(doc, 'No se detectó un video activo', 'error');
                return;
            }
            const userLang = typeof getUserLang === 'function' ? getUserLang() : 'es';
            try {
                const res = await Promise.resolve(toggleAiSubs({ videoId: vid, userLang }));
                const nowActive = typeof res === 'boolean' ? res : checkAiActive(vid);
                tdUpdateIaMenuItemState(doc, btn, iconWrap, sublabelEl, nowActive);
                tdShowToast(
                    doc,
                    nowActive ? '✓ Subtítulos IA activados' : 'Subtítulos IA desactivados',
                    'ok'
                );
            } catch (err) {
                tdShowToast(doc, err?.message || 'No se pudieron iniciar los subtítulos IA', 'error', 3600);
            }
            setTimeout(() => {
                try { dropdown?.close?.(); } catch {}
            }, 250);
        };

        const handleIaDownloadActivate = async (btn, labelEl, dropdown) => {
            if (iaDownloadBusyVid || btn.getAttribute('data-busy') === '1') {
                tdShowToast(doc, 'Ya hay una transcripción IA en curso...', 'ok', 2200);
                return;
            }
            const vid = getVideoId(win?.location?.href || '');
            if (!vid) {
                tdShowToast(doc, 'No se detectó un video activo', 'error');
                return;
            }

            const nativeLang = typeof getUserLang === 'function' ? getUserLang() : '';
            const chosenEngine = resolveAsrEngineChoice((typeof getAsrEngine === 'function' ? getAsrEngine() : '') || readPreferredAsrEngine(doc, nativeLang), nativeLang);
            const chosenAudioLang = (typeof getAiAudioLang === 'function' ? getAiAudioLang() : '') || readPreferredAiAudioLang(doc) || 'auto';
            const chosenTranslate = typeof getAiTranslate === 'function' ? Boolean(getAiTranslate()) : undefined;
            const chosenTranslateLang = (typeof getAiTranslateLang === 'function' ? getAiTranslateLang() : '') || '';
            const modelLabel = formatAsrEngineLabel(chosenEngine);

            iaDownloadBusyVid = vid;
            iaDownloadStatus = `Preparando transcripción IA (${modelLabel})...`;
            btn.setAttribute('data-busy', '1');
            labelEl.textContent = iaDownloadStatus;
            tdShowToast(doc, iaDownloadStatus, 'ok', 0);

            const closeTimer = setTimeout(() => {
                if (iaDownloadBusyVid === vid) {
                    try { dropdown?.close?.(); } catch {}
                }
            }, 350);
            if (typeof closeTimer?.unref === 'function') closeTimer.unref();

            try {
                const result = await aiExtractorFn({
                    videoId: vid,
                    userLang: nativeLang || 'es',
                    asrEngine: chosenEngine,
                    aiAudioLang: chosenAudioLang,
                    ...(typeof chosenTranslate === 'boolean' ? { aiTranslate: chosenTranslate } : {}),
                    ...(chosenTranslateLang ? { aiTranslateLang: chosenTranslateLang } : {}),
                    doc,
                    win,
                    requestFn,
                    onProgress: p => {
                        if (iaDownloadBusyVid !== vid) return;
                        const activeModelLabel = p?.modelLabel || modelLabel;
                        if (p?.phase === 'downloading') {
                            iaDownloadStatus = `Descargando audio (${p.pct || 0}%)...`;
                        } else if (p?.phase === 'compiling_model') {
                            iaDownloadStatus = `Compilando ${activeModelLabel}...`;
                        } else if (p?.phase === 'loading_model') {
                            iaDownloadStatus = (p?.pct || 0) > 0
                                ? `Cargando ${activeModelLabel} (${p.pct || 0}%)...`
                                : `Cargando ${activeModelLabel}...`;
                        } else {
                            iaDownloadStatus = `Transcribiendo con ${activeModelLabel} (${p?.pct || 0}%)...`;
                        }
                        const liveLabel = doc?.querySelector?.(`[${TD_IA_DOWNLOAD_ATTR}="1"] .supratube-td-label`);
                        if (liveLabel) liveLabel.textContent = iaDownloadStatus;
                        if (labelEl) labelEl.textContent = iaDownloadStatus;
                        tdShowToast(doc, iaDownloadStatus, 'ok', 0);
                    }
                });

                clearTimeout(closeTimer);
                iaDownloadBusyVid = '';
                iaDownloadStatus = '';
                downloadFile(result.text, result.filename);
                const copied = await copyText(result.text).catch(() => false);
                const resLabel = result?.modelLabel || modelLabel;
                const doneMsg = copied
                    ? `✓ Transcripción IA (${resLabel}) descargada y copiada al portapapeles`
                    : `✓ Transcripción IA (${resLabel}) descargada en TXT`;
                labelEl.textContent = copied ? '✓ IA descargada y copiada' : '✓ TXT IA descargado';
                tdShowToast(doc, doneMsg, 'ok', 3600);
                setTimeout(() => {
                    try { dropdown?.close?.(); } catch {}
                    labelEl.textContent = 'Descargar transcripción IA';
                    btn.removeAttribute?.('data-busy');
                }, 450);
            } catch (err) {
                clearTimeout(closeTimer);
                iaDownloadBusyVid = '';
                iaDownloadStatus = '';
                const msg = err?.noCaptions
                    ? 'La IA no detectó voz hablada en este video'
                    : (err?.message || 'Error al transcribir con IA');
                labelEl.textContent = 'Error IA al extraer';
                tdShowToast(doc, msg, 'error', 4200);
                setTimeout(() => {
                    labelEl.textContent = 'Descargar transcripción IA';
                    btn.removeAttribute?.('data-busy');
                }, 1800);
            }
        };

        const handleThumbActivate = async (btn, labelEl, dropdown) => {
            if (btn.getAttribute('data-busy') === '1') return;
            const vid = getVideoId(win?.location?.href || '');
            if (!vid) {
                tdShowToast(doc, 'No se detectó un video activo', 'error');
                return;
            }
            const isShorts = isShortsUrl(win?.location?.pathname || '');
            const key = `${vid}:${isShorts ? 's' : 'w'}`;

            // Fast synchronous path when pre-warmed so Chrome never treats window.open as a delayed popup.
            const cachedUrl = thumbCache.get(key);
            if (cachedUrl) {
                openResolvedUrl(cachedUrl);
                setTimeout(() => {
                    try { dropdown?.close?.(); } catch {}
                }, 150);
                return;
            }

            btn.setAttribute('data-busy', '1');
            labelEl.textContent = 'Buscando miniatura HD...';
            try {
                const bestUrl = await prewarmThumbnail(vid, isShorts);
                openResolvedUrl(bestUrl || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
                setTimeout(() => {
                    try { dropdown?.close?.(); } catch {}
                    labelEl.textContent = 'Ver miniatura HD';
                    btn.removeAttribute?.('data-busy');
                }, 200);
            } catch {
                openResolvedUrl(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
                labelEl.textContent = 'Ver miniatura HD';
                btn.removeAttribute?.('data-busy');
            }
        };

        const cleanupDropdown = dd => {
            const stale = dd?.querySelectorAll?.(`[${TD_ITEM_ATTR}="1"], [${TD_IA_ITEM_ATTR}="1"], [${TD_IA_DOWNLOAD_ATTR}="1"], [${TD_THUMB_ATTR}="1"]`) || [];
            for (let j = 0; j < stale.length; j++) {
                try { stale[j].remove(); } catch {}
            }
            const popups = dd?.querySelectorAll?.('yt-sheet-view-model, ytd-menu-popup-renderer') || [];
            for (let j = 0; j < popups.length; j++) {
                tdRestorePopupBounds(popups[j]);
            }
        };

        const removeInjectedItems = () => {
            const dropdowns = doc?.querySelectorAll?.('tp-yt-iron-dropdown') || [];
            for (let i = 0; i < dropdowns.length; i++) {
                cleanupDropdown(dropdowns[i]);
            }
            const items = doc?.querySelectorAll?.(`[${TD_ITEM_ATTR}="1"], [${TD_IA_ITEM_ATTR}="1"], [${TD_IA_DOWNLOAD_ATTR}="1"], [${TD_THUMB_ATTR}="1"]`) || [];
            for (let i = 0; i < items.length; i++) {
                try { items[i].remove(); } catch {}
            }
        };

        const scan = () => {
            if (!doc) return;
            if (!isAnyEnabled()) {
                removeInjectedItems();
                return;
            }

            const collectMenuHosts = () => {
                const seen = new Set();
                const out = [];
                const dropdowns = doc.querySelectorAll?.('tp-yt-iron-dropdown') || [];
                for (let i = 0; i < dropdowns.length; i++) {
                    if (!seen.has(dropdowns[i])) {
                        seen.add(dropdowns[i]);
                        out.push(dropdowns[i]);
                    }
                }
                const sheets = doc.querySelectorAll?.('yt-sheet-view-model') || [];
                for (let i = 0; i < sheets.length; i++) {
                    if (sheets[i].closest?.('tp-yt-iron-dropdown')) continue;
                    const host = sheets[i].parentElement || sheets[i];
                    if (!seen.has(host)) {
                        seen.add(host);
                        out.push(host);
                    }
                }
                return out;
            };

            const dropdowns = collectMenuHosts();
            for (let i = 0; i < dropdowns.length; i++) {
                const dd = dropdowns[i];
                if (!tdIsDropdownVisible(dd, win)) {
                    cleanupDropdown(dd);
                    continue;
                }
                const match = tdIdentifyMenuTarget(dd, win, lastTrigger);
                if (!match.ok) {
                    cleanupDropdown(dd);
                    continue;
                }
                const iaAllowed = match.kind === 'shorts' && aiSubtitlesEnabled;
                let existingIa = match.listEl.querySelector?.(`[${TD_IA_ITEM_ATTR}="1"]`);
                if (!iaAllowed && existingIa) {
                    const staleIa = match.listEl.querySelectorAll?.(`[${TD_IA_ITEM_ATTR}="1"]`) || [existingIa];
                    for (let k = 0; k < staleIa.length; k++) {
                        try { staleIa[k].remove(); } catch {}
                    }
                    existingIa = null;
                }

                let existingTd = match.listEl.querySelector?.(`[${TD_ITEM_ATTR}="1"]`);
                let existingIaDl = match.listEl.querySelector?.(`[${TD_IA_DOWNLOAD_ATTR}="1"]`);
                let existingThumb = match.listEl.querySelector?.(`[${TD_THUMB_ATTR}="1"]`);

                if (!transcriptEnabled) {
                    if (existingTd) { try { existingTd.remove(); } catch {} existingTd = null; }
                    if (existingIaDl) { try { existingIaDl.remove(); } catch {} existingIaDl = null; }
                }
                if (!thumbEnabled && existingThumb) {
                    try { existingThumb.remove(); } catch {}
                    existingThumb = null;
                }

                const curVid = getVideoId(win?.location?.href || '');
                const busyText = iaDownloadBusyVid && curVid && iaDownloadBusyVid === curVid ? iaDownloadStatus : '';
                if (thumbEnabled && curVid) {
                    prewarmThumbnail(curVid, match.kind === 'shorts');
                }

                const needIa = iaAllowed && !existingIa;
                const needTd = transcriptEnabled && !existingTd;
                const needIaDl = transcriptEnabled && !existingIaDl;
                const needThumb = thumbEnabled && !existingThumb;

                if (!needIa && !needTd && !needIaDl && !needThumb) {
                    if (existingIa) {
                        tdUpdateIaMenuItemState(
                            doc,
                            existingIa,
                            existingIa.querySelector?.('.supratube-td-icon'),
                            existingIa.querySelector?.('.supratube-td-sublabel'),
                            checkAiActive(curVid)
                        );
                    }
                    if (existingIaDl) {
                        const dlLabel = existingIaDl.querySelector?.('.supratube-td-label');
                        if (busyText) {
                            existingIaDl.setAttribute('data-busy', '1');
                            if (dlLabel) dlLabel.textContent = busyText;
                        } else if (existingIaDl.getAttribute?.('data-busy') !== '1' && dlLabel) {
                            dlLabel.textContent = 'Descargar transcripción IA';
                        }
                    }
                    continue;
                }

                tdEnsureStyles(doc);
                tdExpandPopupBounds(match.popup, win);

                const sampleItem = match.listEl.querySelector?.('yt-list-item-view-model, ytd-menu-service-item-renderer, tp-yt-paper-item');
                const sibH = sampleItem?.getBoundingClientRect?.().height || (match.kind === 'watch' ? 36 : 40);
                const sampleTextHost = sampleItem?.querySelector?.('.ytListItemViewModelTitle, .ytAttributedStringHost, .yt-core-attributed-string, yt-formatted-string') || sampleItem;
                const sibColor = sampleTextHost && typeof win?.getComputedStyle === 'function'
                    ? (win.getComputedStyle(sampleTextHost)?.color || '')
                    : '';
                const isDark = tdIsDarkTheme(doc, sibColor);
                const refNode = tdFindInsertionRef(match.listEl, match.kind);

                const insertItem = el => {
                    if (refNode && typeof match.listEl.insertBefore === 'function') {
                        match.listEl.insertBefore(el, refNode);
                    } else {
                        match.listEl.appendChild(el);
                    }
                };

                if (needIa) {
                    insertItem(tdCreateIaMenuItem(
                        doc,
                        match.kind,
                        Math.round(sibH),
                        sibColor,
                        isDark,
                        checkAiActive(curVid),
                        (btn, iconWrap, sublabelEl) => {
                            handleIaActivate(btn, iconWrap, sublabelEl, dd);
                        }
                    ));
                }
                if (needTd) {
                    insertItem(tdCreateMenuItem(doc, match.kind, Math.round(sibH), sibColor, isDark, (btn, labelEl) => {
                        handleActivate(btn, labelEl, dd);
                    }));
                }
                if (needIaDl) {
                    insertItem(tdCreateIaDownloadMenuItem(
                        doc,
                        match.kind,
                        Math.round(sibH),
                        sibColor,
                        isDark,
                        busyText,
                        (btn, labelEl) => {
                            handleIaDownloadActivate(btn, labelEl, dd);
                        }
                    ));
                }
                if (needThumb) {
                    insertItem(tdCreateThumbMenuItem(doc, match.kind, Math.round(sibH), sibColor, isDark, (btn, labelEl) => {
                        handleThumbActivate(btn, labelEl, dd);
                    }));
                }
            }
        };

        const scheduleScan = () => {
            if (scanScheduled || !isAnyEnabled()) return;
            scanScheduled = true;
            setTimeout(() => {
                scanScheduled = false;
                scan();
            }, 40);
        };

        const ensureListenersAndObserver = () => {
            if (!doc) return;
            if (!observer && typeof win?.MutationObserver === 'function') {
                doc.addEventListener?.('click', onDocClickCapture, true);
                observer = new win.MutationObserver(() => scheduleScan());
                const root = doc.body || doc.documentElement || doc.querySelector?.('ytd-popup-container');
                if (root) {
                    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'aria-hidden'] });
                }
            }
        };

        const setOptions = ({ transcript, thumbnail, aiSubtitles } = {}) => {
            if (typeof transcript === 'boolean') transcriptEnabled = transcript;
            if (typeof thumbnail === 'boolean') thumbEnabled = thumbnail;
            if (typeof aiSubtitles === 'boolean') aiSubtitlesEnabled = aiSubtitles;
            if (isAnyEnabled()) {
                ensureListenersAndObserver();
                scan();
            } else {
                removeInjectedItems();
            }
        };

        const setEnabled = val => {
            if (val && typeof val === 'object') {
                setOptions(val);
                return;
            }
            const next = Boolean(val);
            transcriptEnabled = next;
            thumbEnabled = next;
            aiSubtitlesEnabled = next;
            if (isAnyEnabled()) {
                ensureListenersAndObserver();
                scan();
            } else {
                removeInjectedItems();
            }
        };

        const destroy = () => {
            transcriptEnabled = false;
            thumbEnabled = false;
            aiSubtitlesEnabled = false;
            removeInjectedItems();
            try { doc?.getElementById?.(TD_TOAST_ID)?.remove?.(); } catch {}
            try { doc?.removeEventListener?.('click', onDocClickCapture, true); } catch {}
            if (observer) {
                try { observer.disconnect(); } catch {}
                observer = null;
            }
        };

        return { setEnabled, setOptions, scan, destroy };
    }

    return {
        TD_STYLE_ID,
        TD_ITEM_ATTR,
        TD_IA_ITEM_ATTR,
        TD_IA_DOWNLOAD_ATTR,
        TD_THUMB_ATTR,
        TD_TOAST_ID,
        TD_BLOCK_SIZE,
        TD_HEROICON_SVG_URL,
        TD_HEROICON_FALLBACK_URL,
        TD_THUMB_ICON_SVG_URL,
        TD_THUMB_ICON_FALLBACK_URL,
        TD_INNERTUBE_CLIENTS,
        cleanTranscriptCueText,
        formatTranscriptTimestamp,
        buildTranscriptBlocks,
        buildTranscriptTxt,
        sanitizeTranscriptFilename,
        chooseTranscriptDownloadTrack,
        buildGetTranscriptParamsCandidates,
        buildThumbnailCandidates,
        resolveMaxResThumbnailUrl,
        tdRecoverRawSubtitleCues,
        extractVideoTranscript,
        extractAiVideoTranscript,
        createTranscriptDownloadController
    };
})();

// --- ai-summary.js ---
const AI_STYLE_ID = 'supratube-ia-styles';
const AI_RESUME_WRAP_ID = 'supratube-ia-resume-wrap';
const AI_RESUME_BTN_ID = 'supratube-ia-resume-btn';
const AI_CORRECT_BTN_ID = 'supratube-ia-correct-btn';
const AI_CHIP_WRAP_CLASS = 'supratube-ia-chip-wrap';
const AI_CHIP_BTN_CLASS = 'supratube-ia-chip-btn';
const AI_LEGACY_CARD_CLASS = 'supratube-ia-tarjeta-activa';

const AI_SUMMARY_PROMPT = `Resume este video de YouTube.

Instrucciones IMPORTANTES:

1. LONGITUD: Tu respuesta debe ser con un maximo de 500 caracteres.
2. MARKDOWN: Usalo siempre en toda respuesta.
3. LA REGLA: Responde sin hipelalia, breve y directo. Siempre da respuestas que respondan como si fueran alguien que se vio el video completo. La respuesta debe ahorrarte verte el video, es un spoiler si o si que te evite verte el video. Añade los puntos donde se mencionan en el video lo que dices.
4. ESTRUCTURA DINÁMICA (Aplica la que corresponda al tipo de video):
   - Si el video es un "Top", ranking o lista: Enumera explícitamente cada puesto del top y redacta una breve descripción de lo que ocurre o se explica en cada uno. Has esto estructurado breve y sin hiperlalia.
   - Si el video es narrativo, un documental, un gameplay o explicativo: Divide tu resumen en tres bloques: "Inicio", "Desarrollo" y "Desenlace" pero no menciones el titulo de estos solo has un parrafo por cada uno y añade detalles que solo responderia si eres alguien que se vio el video completo.
   - Si el video es musica, identifica la obra original especifica autor, obra, año y nacionalidad quirurjicamente (aveces si es un autor indie puedes usar su pseudonimo y/o investigar en foros o en plataformas de archivos donde se publico su obra (soundcloud, newground, etc) y investigar minusiosamente aun más dando con el nombre del autor usando como termino de busqueda este pseudonimo y/o el nombre de la obra, (un ejemplo de busqueda minusiosa) por ejemplo: El caso de adobe universal patcher, buscando una obra puedes encontrar que la obra fue archivado en modarchive.org bajo el nombre de easter_egg.xm formato similar a un .midi que en su epoca era popular para componer temas para keygens y como autor påskchip, viendo los metadatos del archivo dice que el autor realmente es "Ghidorah" donde dice que la cancion fue hecha en "älandsbro" un lugar de europa), la obra siempre en negrita, el autor y la fecha tambien, menciona esto brevemente antes del inicio desarrollo y final.`;

const CORRECCION_ABSOLUTA_PROTOCOL = `Descomprime cronicas, relatos historicos, noticias polarizantes y argumentos mediante lectura por ejes, proceso de activacion, falsabilidad y la Prueba del Espejo. Usala cuando el usuario pida aplicar la correccion absoluta, analizar o desarmar una cronica o fuente sesgada, auditar la densidad artificial de un relato, o blindar y corregir un argumento sin puntos ciegos.

Instructions
Correccion Absoluta
Protocolo autocalibrado de lectura critica de fuentes, descompresion de cronicas y blindaje dialectico. Separa el ruido editorial o el impacto de un estallido de las proporciones reales mediante cuatro dimensiones independientes, criterios de falsabilidad previa y simetria probatoria.

Cuando Usar
El usuario pide aplicar la "correccion absoluta" o el protocolo de lectura de cronicas por ejes y proceso.
Se analiza una cronica historica, noticia, relato polarizante o fuente que presenta un conflicto o rechazo como si fuera un bloque monolitico y unanime.
Se busca auditar, corregir o blindar un argumento propio o ajeno eliminando dicotomias falsas, sesgos de confirmacion y puntos ciegos.
Se requiere un guion de debate riguroso basado en primeros principios, acero interpretativo (steelmanning) y control de simetria.
Pasos del Protocolo
1. Tesis Operativa y Descompresion Inicial
Toda cronica o relato registra lo que quiso destacar quien tenia la pluma, no cuantas personas pensaban igual. El tamano de un estallido violento o la dureza de una ley tampoco miden proporciones demograficas, porque una minoria organizada tiene apalancamiento asimetrico y puede causar un dano enorme o capturar una institucion ante una mayoria pasiva.

La ilusion de "densidad monolitica" ocurre cuando se proyecta sin evidencia lo que sucede en una dimension sobre las otras (mientras que confirmar con evidencia que todas eran altas es un hallazgo valido). Descomprimir un relato consiste en medir cada dimension por separado.

2. Evaluacion en las Cuatro Dimensiones
Evalua el caso separando cuatro ejes independientes antes de emitir un juicio:

Clima (Peso Medio) - ¿Estaba instalado el prejuicio o agravio?

Indicios hacia Amplio: Sermones, leyes previas, literatura o calumnias recurrentes durante decadas en varios estratos.
Indicios hacia Faccioso o Dividido: Convivencia previa documentada sin friccion; discurso hostil reciente o importado.
Participacion (Peso Alto) - ¿Quien actuo realmente y que hizo falta para moverlo?

Indicios hacia Amplio: Accion horizontal simultanea en varios lugares; composicion transversal documentada (grupos sin un mismo interes material actuando juntos, advirtiendo siempre que una faccion tambien puede reclutar a varios sectores con promesas distintas).
Indicios hacia Faccioso o Dividido: Grupos pequenos e identificables; incentivos selectivos registrados (quitas de deudas, botin) o amenazas y sanciones de segundo orden contra vecinos tibios.
Poder (Peso Alto) - ¿Como se comportaron y dividieron las capas de autoridad (central, local, gremial, judicial)?

Indicios hacia Amplio: Todas las capas empujan en la misma direccion, o intentan frenar el estallido y son desbordadas desde abajo.
Indicios hacia Faccioso o Dividido: Golpe institucional previo para deponer a autoridades locales protectoras; choque abierto entre capas de mando.
Dia Despues (Peso Bajo / Ambiguo) - ¿Que ocurrio cuando bajo la espuma?

Indicios hacia Amplio: Nuevo orden o exclusion sostenidos a bajo costo de vigilancia.
Indicios hacia Faccioso o Dividido: Evasion reiterada, quejas constantes por incumplimiento o readmision pragmatica (nunca decide por si solo, pues la readmision tambien puede deberse a costos fiscales insostenibles).
Asigna a cada dimension uno de cinco resultados validos:

Alto
Bajo
Dividido
Inclinado hacia [X] (con baja confianza): Usalo cuando los indicios sean debiles o indirectos pero apunten en una direccion antes de rendirte a la indeterminacion.
Indeterminado por falta de registro: Ultimo recurso cuando la fuente calla o las objeciones simetricas anulan ambas hipotesis. Nunca lo uses como refugio comodo para evitar analizar indicios, pero recuerda que basta para refutar afirmaciones de unanimidad absoluta.
3. Procedimiento de Auditoria en 7 Pasos
Delimitacion de jurisdiccion: Declara que prueba la fuente por si sola (existencia del discurso y capacidad de dano o registro) y que no prueba (proporcion demografica).
Auditoria de incentivos: Identifica quien escribe, para quien y en medio de que disputa para orientar la busqueda de omisiones, sin invalidar automaticamente sus datos.
Lectura forense interna (intramuros): Extrae las fricciones que el propio texto confiesa involuntariamente (autoridades desplazadas, reproches a vecinos tibios, promesas materiales, divisiones de mando).
Triangulacion externa (extramuros): Cruza con registros de incentivos opuestos (fiscales, judiciales, comerciales, cronicas rivales), considerando el sesgo de supervivencia de cada archivo.
Control de tasa base: Compara con comunidades equivalentes bajo el mismo estimulo. Si solo conoces casos aislados, declaralos como excepciones que prueban posibilidad, nunca frecuencia.
Clausula de falsabilidad previa: Declara antes de concluir que evidencia concreta te obligaria a cambiar de lectura y devolver la pieza eliminada (regla del 10% de primeros principios).
Control de simetria (La Prueba del Espejo): Toma la misma objecion metodologica con la que cuestionaste la fuente y aplicala palabra por palabra contra tu propia hipotesis alternativa. Si tu hipotesis cae ante la misma exigencia y no hay indicios menores que inclinen la balanza con baja confianza, declara la dimension como Indeterminada.
4. Guion de Bolsillo para Debate en Vivo
Cuando el usuario necesite responder en una conversacion o debate rapido, estructura la intervencion en tres movimientos:

Conceder y separar: Reconoce la gravedad del hecho y la existencia del clima cultural, pero separa de inmediato tres cosas: el clima de fondo, cuanta gente paso a la accion y que hicieron las autoridades.
Preguntar por el cuello de botella: Cuestiona si la accion fue horizontal y espontanea, o si requirio desplazar autoridades locales primero, ofrecer beneficios selectivos o presionar a los indecisos.
Abrir las tres salidas: Si fue horizontal y desbordo autoridades, concede que el rechazo activo era amplio; si hubo golpes previos o incentivos facciosos, senala que una faccion activo un prejuicio de fondo; si la fuente solo muestra el incendio final sin el proceso, concluye que prueba el dano pero deja indeterminado cuantos lo apoyaban.
Errores Comunes a Evitar
Confundir existencia o efecto con proporcion: Un disidente costoso prueba que no habia unanimidad, no que fuera mayoria. Un incendio enorme prueba capacidad destructiva, no mayoria ni minoria.
Restar motivos que se suman: Los incentivos materiales (deudas, botin) no prueban ausencia de prejuicio ideologico; demuestran oportunismo faccioso operando sobre un clima cultural.
Confundir excepcion personal con cambio de clima: Proteger o comerciar con un vecino conocido demuestra friccion practica, pero puede coexistir con hostilidad hacia el grupo en abstracto.
Usar el silencio de la fuente como prueba: Que el cronista no mencione incentivos o resistencias no prueba que no existieran; ausencia de registro no es ausencia del hecho.
Citar sin verificacion directa: Nunca cites signaturas, folios, cifras finas o repartos de multas que no esten verificados directamente. Tres casos solidos y verificados valen mas que diez referencias dudosas.
Exagerar fallos o contradicciones del interlocutor: Aplica caridad interpretativa (steelmanning), formula la tesis ajena en su version mas fuerte, concede rapido lo verdadero y verifica que una contradiccion sea real antes de senalarla.
Usar metaforas como pruebas: El bisturi de primeros principios (quitar peso muerto y devolver la pieza si el relato falla) ilustra la actitud de limpieza, pero solo la evidencia del proceso decide.`;

const AI_CORRECTED_PROMPT = `Analiza este video y dame la versión corregida y honesta de lo que realmente pasó según su contenido y evidencia, quitando exageraciones o encuadres sesgados.

Reglas obligatorias de tu respuesta:
1. LONGITUD: Máximo 500 caracteres en total.
2. IDIOMA Y ESTILO: En español simple y neutro, no erudito, directo y fácil de entender.
3. HONESTIDAD: Di qué pasó realmente según los hechos verificables del video y qué queda sin probarse.

Aplica este protocolo para elaborar tu respuesta:

${CORRECCION_ABSOLUTA_PROTOCOL}`;

const AI_ACTION_BUTTONS = [
    {
        id: AI_RESUME_BTN_ID,
        wrapId: 'supratube-ia-resume-chip-wrap',
        label: 'Resume de verdad',
        prompt: AI_SUMMARY_PROMPT
    },
    {
        id: AI_CORRECT_BTN_ID,
        wrapId: 'supratube-ia-correct-chip-wrap',
        label: 'Dame la version corregida',
        prompt: AI_CORRECTED_PROMPT
    }
];

const AI_SUMMARY_CSS = `
    .${AI_CHIP_WRAP_CLASS} {
        opacity: 1 !important;
        animation: none !important;
    }

    .ytwYouChatChipsDataChip.${AI_CHIP_BTN_CLASS} {
        border: 1.5px solid #22c55e !important;
        background: rgba(34, 197, 94, 0.12) !important;
        color: var(--yt-spec-text-primary, #f1f1f1) !important;
        transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .ytwYouChatChipsDataChip.${AI_CHIP_BTN_CLASS}:hover:not(:disabled) {
        background: rgba(34, 197, 94, 0.22) !important;
        border-color: #4ade80 !important;
        box-shadow: 0 0 0 1px rgba(74, 222, 128, 0.35);
    }

    .ytwYouChatChipsDataChip.${AI_CHIP_BTN_CLASS}:disabled {
        opacity: 0.65;
        cursor: wait;
    }

    html:not([dark]) .ytwYouChatChipsDataChip.${AI_CHIP_BTN_CLASS} {
        color: var(--yt-spec-text-primary, #0f0f0f) !important;
        background: rgba(34, 197, 94, 0.10) !important;
    }
`;

function aiIsBoxVisible(el) {
    return Boolean(el && el.isConnected !== false && el.offsetWidth > 0 && el.offsetHeight > 0);
}

function aiIsInputVisible(el) {
    return Boolean(el && el.isConnected !== false && el.offsetParent !== null && el.offsetWidth > 0);
}

function aiFindFirstVisible(root, selector, visibilityFn = aiIsBoxVisible) {
    const list = root?.querySelectorAll?.(selector);
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
        if (visibilityFn(list[i])) return list[i];
    }
    return null;
}

function removeInjectedAiUi(doc) {
    doc?.body?.classList?.remove?.(AI_LEGACY_CARD_CLASS);
    doc?.getElementById?.(AI_RESUME_WRAP_ID)?.remove?.();
    for (const action of AI_ACTION_BUTTONS) {
        doc?.querySelectorAll?.(`#${action.wrapId}, #${action.id}`)?.forEach?.(el => el.remove?.());
    }
}

/** Inject YouTube IA green chip styles idempotently without hiding any chat elements. */
function injectAiSummaryStyles(doc) {
    if (!doc?.createElement) return null;
    const existing = doc.getElementById?.(AI_STYLE_ID);
    if (existing) {
        if (existing.textContent !== AI_SUMMARY_CSS) {
            existing.textContent = AI_SUMMARY_CSS;
        }
        return existing;
    }

    const style = doc.createElement('style');
    style.id = AI_STYLE_ID;
    style.textContent = AI_SUMMARY_CSS;
    const target = doc.head || doc.documentElement;
    target?.appendChild?.(style);
    return style;
}

/** Mount green AI suggestion chips directly inside the first visible <you-chat-chips-data> list. */
function ensureAiButtons(doc, onActionClick = null) {
    if (!doc?.querySelectorAll) return [];

    // Remove legacy outer wrapper so flex-row <you-chat-item-view-model> is never squeezed.
    doc.getElementById?.(AI_RESUME_WRAP_ID)?.remove?.();
    doc.body?.classList?.remove?.(AI_LEGACY_CARD_CLASS);

    const chipsEl = aiFindFirstVisible(doc, 'you-chat-chips-data');
    if (!chipsEl) return [];

    const mounted = [];
    for (const action of AI_ACTION_BUTTONS) {
        // Deduplicate any stale or duplicate copies across the panel.
        let keptWrap = null;
        const allWraps = doc.querySelectorAll(`#${action.wrapId}`);
        for (let i = 0; i < allWraps.length; i++) {
            if (!keptWrap && allWraps[i].parentElement === chipsEl) {
                keptWrap = allWraps[i];
            } else {
                allWraps[i].remove?.();
            }
        }
        const allBtns = doc.querySelectorAll(`#${action.id}`);
        for (let i = 0; i < allBtns.length; i++) {
            if (keptWrap && allBtns[i].parentElement === keptWrap) continue;
            if (allBtns[i].parentElement?.id === action.wrapId) {
                allBtns[i].parentElement.remove?.();
            } else {
                allBtns[i].remove?.();
            }
        }

        const existingBtn = keptWrap?.querySelector?.(`#${action.id}`);
        if (keptWrap && existingBtn) {
            existingBtn.__supratubeOnClick = () => onActionClick?.(action);
            mounted.push(existingBtn);
            continue;
        }
        keptWrap?.remove?.();

        const wrap = doc.createElement('div');
        wrap.id = action.wrapId;
        wrap.className = `ytwYouChatChipsDataChipWrapper ${AI_CHIP_WRAP_CLASS}`;

        wrap.addEventListener('click', ev => {
            ev?.stopPropagation?.();
        });

        const btn = doc.createElement('button');
        btn.id = action.id;
        btn.type = 'button';
        btn.className = `ytwYouChatChipsDataChip ${AI_CHIP_BTN_CLASS}`;
        btn.textContent = action.label;
        btn.__supratubeOnClick = () => onActionClick?.(action);
        btn.addEventListener('click', ev => {
            ev?.preventDefault?.();
            ev?.stopPropagation?.();
            btn.__supratubeOnClick?.();
        });

        wrap.appendChild(btn);
        chipsEl.appendChild(wrap);
        mounted.push(btn);
    }

    return mounted;
}

/** Create passive AI chip controller: injects the green chips only, never alters or hides chat UI. */
function createAiSummaryController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = id => clearTimeout(id)
} = {}) {
    const state = {
        currentVideoId: '',
        inyectando: false,
        _submitTimer: null,
        _panelObs: null,
        _observedPanelRoot: null
    };

    function clearPendingTimers() {
        clearTimer(state._submitTimer);
        state._submitTimer = null;
    }

    function setButtonsDisabled(disabled) {
        for (const action of AI_ACTION_BUTTONS) {
            const btn = doc?.getElementById?.(action.id);
            if (btn) btn.disabled = Boolean(disabled);
        }
    }

    function resetForVideo(videoId = '') {
        clearPendingTimers();
        state.currentVideoId = videoId;
        state.inyectando = false;
        setButtonsDisabled(false);
        doc?.body?.classList?.remove?.(AI_LEGACY_CARD_CLASS);
    }

    function teardownDisabled() {
        clearPendingTimers();
        state._panelObs?.disconnect?.();
        state._panelObs = null;
        state._observedPanelRoot = null;
        state.inyectando = false;
        removeInjectedAiUi(doc);
        doc?.getElementById?.(AI_STYLE_ID)?.remove?.();
    }

    function setTextareaPromptValue(cajaTexto, text) {
        cajaTexto.click?.();
        cajaTexto.focus?.();
        cajaTexto.select?.();

        let inserted = false;
        try {
            if (typeof doc.execCommand === 'function') {
                inserted = doc.execCommand('insertText', false, text);
            }
        } catch {}

        if (!inserted || String(cajaTexto.value || '') !== text) {
            const proto = win?.HTMLTextAreaElement?.prototype;
            const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
            if (desc?.set) {
                desc.set.call(cajaTexto, text);
            } else {
                cajaTexto.value = text;
            }
        }

        const EventCtor = win?.Event || Event;
        cajaTexto.dispatchEvent(new EventCtor('input', { bubbles: true, cancelable: true, composed: true }));
        cajaTexto.dispatchEvent(new EventCtor('change', { bubbles: true, cancelable: true, composed: true }));
    }

    function handleActionClick(action) {
        if (state.inyectando || !state.currentVideoId || !action?.prompt) return;
        const cajaTexto = aiFindFirstVisible(doc, 'textarea.chatInputViewModelChatInput', aiIsInputVisible);
        if (!cajaTexto) return;

        state.inyectando = true;
        const clickVid = state.currentVideoId;
        setButtonsDisabled(true);

        setTextareaPromptValue(cajaTexto, action.prompt);

        state._submitTimer = setTimer(() => {
            if (state.currentVideoId !== clickVid) {
                state.inyectando = false;
                setButtonsDisabled(false);
                return;
            }

            const KeyEventCtor = win?.KeyboardEvent || KeyboardEvent;
            const enterConfig = { bubbles: true, cancelable: true, composed: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 };
            cajaTexto.dispatchEvent(new KeyEventCtor('keydown', enterConfig));
            cajaTexto.dispatchEvent(new KeyEventCtor('keypress', enterConfig));
            cajaTexto.dispatchEvent(new KeyEventCtor('keyup', enterConfig));

            const formulario = cajaTexto.closest?.('form.chatInputViewModelChatInputForm') || doc;
            const botonEnviar = formulario.querySelector?.(
                'button[aria-label="Enviar"], button[aria-label="Send"], button[type="submit"]'
            );
            if (botonEnviar && !botonEnviar.disabled) {
                botonEnviar.click();
            }

            state.inyectando = false;
            setButtonsDisabled(false);
        }, 400);
    }

    function findAskPanelRoot() {
        const youChatEl =
            aiFindFirstVisible(doc, 'you-chat-chips-data') ||
            aiFindFirstVisible(doc, 'textarea.chatInputViewModelChatInput', aiIsInputVisible);
        return (
            youChatEl?.closest?.('ytd-engagement-panel-section-list-renderer') ||
            youChatEl?.parentElement ||
            doc?.body ||
            null
        );
    }

    function ensurePanelObserver() {
        if (typeof win?.MutationObserver !== 'function') return;
        const root = findAskPanelRoot();
        if (!root || state._observedPanelRoot === root) return;

        state._panelObs?.disconnect?.();
        state._observedPanelRoot = root;
        state._panelObs = new win.MutationObserver(() => {
            if (!state.currentVideoId) return;
            ensureAiButtons(doc, handleActionClick);
        });
        state._panelObs.observe(root, { childList: true, subtree: true });
    }

    function tick({ enabled = true, url = '', videoId = '' } = {}) {
        if (!doc) return;
        if (!enabled) {
            teardownDisabled();
            return;
        }

        if (!String(url).includes('/watch') || !videoId) {
            if (state.currentVideoId) resetForVideo('');
            return;
        }

        injectAiSummaryStyles(doc);

        if (videoId !== state.currentVideoId) {
            resetForVideo(videoId);
        }

        ensurePanelObserver();
        ensureAiButtons(doc, handleActionClick);
    }

    function destroy() {
        clearPendingTimers();
        state._panelObs?.disconnect?.();
        state._panelObs = null;
        state._observedPanelRoot = null;
        removeInjectedAiUi(doc);
        doc?.getElementById?.(AI_STYLE_ID)?.remove?.();
    }

    return {
        state,
        resetForVideo,
        tick,
        destroy
    };
}

// --- transcript-download.js ---
// Adaptador ESM/bundle hacia __supratubeTdExports (en subtitles.js).

const {
    TD_STYLE_ID,
    TD_ITEM_ATTR,
    TD_IA_ITEM_ATTR,
    TD_IA_DOWNLOAD_ATTR,
    TD_THUMB_ATTR,
    TD_TOAST_ID,
    TD_BLOCK_SIZE,
    TD_HEROICON_SVG_URL,
    TD_HEROICON_FALLBACK_URL,
    TD_THUMB_ICON_SVG_URL,
    TD_THUMB_ICON_FALLBACK_URL,
    TD_INNERTUBE_CLIENTS,
    cleanTranscriptCueText,
    formatTranscriptTimestamp,
    buildTranscriptBlocks,
    buildTranscriptTxt,
    sanitizeTranscriptFilename,
    chooseTranscriptDownloadTrack,
    buildGetTranscriptParamsCandidates,
    buildThumbnailCandidates,
    resolveMaxResThumbnailUrl,
    extractVideoTranscript,
    extractAiVideoTranscript,
    createTranscriptDownloadController
} = __supratubeTdExports;

// --- shorts-boost.js ---
// Núcleo unificado de optimización de YouTube (videos, Shorts y carga de la plataforma).

const YT_OPT_FLAGS = Object.freeze({
    web_animated_actions: false,
    web_animated_like: false,
    web_animated_like_lazy_load: false,
    smartimation_background: false,
    kevlar_measure_ambient_mode_idle: false,
    kevlar_watch_cinematics: false,
    kevlar_watch_cinematics_invisible: false,
    web_cinematic_theater_mode: false,
    web_cinematic_fullscreen: false,
    web_cinematic_masthead: false
});

const YT_OPT_CSS_ID = 'supratube-yt-opt-css';
const YT_OPT_CSS = `
    html[data-supratube-yt-opt="1"] ytd-shorts,
    html[data-supratube-yt-opt="1"] #shorts-container {
        overscroll-behavior-y: contain;
    }
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer[is-active] #player-container {
        backface-visibility: hidden;
    }
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer[data-st-reclaimed="1"] * {
        animation: none !important;
        transition: none !important;
    }
    html[data-supratube-yt-opt="1"] #cinematics,
    html[data-supratube-yt-opt="1"] #cinematics-container,
    html[data-supratube-yt-opt="1"] #ambient-container,
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer .ytp-gradient-top,
    html[data-supratube-yt-opt="1"] ytd-reel-video-renderer .ytp-gradient-bottom {
        display: none !important;
    }
    html[data-supratube-yt-opt="1"] #frosted-glass.ytd-app,
    html[data-supratube-yt-opt="1"] #background.ytd-masthead,
    html[data-supratube-yt-opt="1"] ytd-guide-renderer,
    html[data-supratube-yt-opt="1"] ytd-mini-guide-renderer,
    html[data-supratube-yt-opt="1"] ytd-playlist-panel-renderer#playlist,
    html[data-supratube-yt-opt="1"] .ytp-delhi-modern .ytp-popup {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
    }
    html[data-supratube-yt-opt="1"] .ytp-contextmenu,
    html[data-supratube-yt-opt="1"] .ytp-settings-menu {
        will-change: auto !important;
    }
    html[data-supratube-yt-opt="1"] ytd-browse ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-search ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-browse .ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-search .ytd-moving-thumbnail-renderer,
    html[data-supratube-yt-opt="1"] ytd-browse ytd-thumbnail-overlay-loading-preview-renderer,
    html[data-supratube-yt-opt="1"] ytd-search ytd-thumbnail-overlay-loading-preview-renderer,
    html[data-supratube-yt-opt="1"] ytd-browse ytd-video-preview,
    html[data-supratube-yt-opt="1"] ytd-search ytd-video-preview,
    html[data-supratube-yt-opt="1"] ytd-browse #video-preview-container,
    html[data-supratube-yt-opt="1"] ytd-search #video-preview-container,
    html[data-supratube-yt-opt="1"] ytd-channel-video-player-renderer,
    html[data-supratube-yt-opt="1"] #c4-player {
        display: none !important;
        pointer-events: none !important;
    }
    html[data-supratube-yt-opt="1"] tp-yt-paper-ripple,
    html[data-supratube-yt-opt="1"] .yt-spec-touch-feedback-shape,
    html[data-supratube-yt-opt="1"] lottie-player,
    html[data-supratube-yt-opt="1"] .smartimation__border {
        display: none !important;
        animation: none !important;
    }
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] yt-animated-rolling-number *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-browse *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-search *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-watch-flexy #below *,
    html[data-supratube-yt-opt="1"][data-supratube-frame-pressure="1"] ytd-watch-flexy #secondary * {
        box-shadow: none !important;
        text-shadow: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        animation: none !important;
        transition: none !important;
    }
    html[data-supratube-yt-opt="1"] ytd-comment-thread-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: auto 110px !important;
    }
    html[data-supratube-yt-opt="1"] ytd-compact-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: auto 104px !important;
    }
    html[data-supratube-yt-opt="1"] ytd-playlist-panel-video-renderer {
        content-visibility: auto !important;
        contain: layout style !important;
        contain-intrinsic-size: auto 64px !important;
    }
`;

const AV1_CODEC_RE = /\bav01\b|av01\./i;
const AV1_HW_STORAGE_KEY = 'supratube_av1_hw';
const AV1_PROBE_CONFIG = Object.freeze({
    type: 'media-source',
    video: Object.freeze({
        contentType: 'video/mp4; codecs="av01.0.08M.08"',
        width: 1920,
        height: 1080,
        bitrate: 4000000,
        framerate: 30
    })
});

function detectAv1HardwareSupport(win = typeof window !== 'undefined' ? window : null) {
    if (!win) return null;
    if (win.__supratubeAv1Hw === true || win.__supratubeAv1Hw === false) {
        return win.__supratubeAv1Hw;
    }
    try {
        const cached = win.localStorage?.getItem?.(AV1_HW_STORAGE_KEY);
        if (cached === '1') {
            win.__supratubeAv1Hw = true;
        } else if (cached === '0') {
            win.__supratubeAv1Hw = false;
        } else {
            win.__supratubeAv1Hw = null;
        }
    } catch {
        win.__supratubeAv1Hw = null;
    }

    const decodingInfo = win.navigator?.mediaCapabilities?.decodingInfo;
    if (typeof decodingInfo === 'function') {
        if (!win.__supratubeAv1HwProbed) {
            win.__supratubeAv1HwProbed = true;
            try {
                const res = decodingInfo.call(win.navigator.mediaCapabilities, AV1_PROBE_CONFIG);
                if (res && typeof res.then === 'function') {
                    res.then(info => {
                        const hw = Boolean(info && info.supported && info.powerEfficient);
                        win.__supratubeAv1Hw = hw;
                        try { win.localStorage?.setItem?.(AV1_HW_STORAGE_KEY, hw ? '1' : '0'); } catch {}
                    }).catch(() => {});
                }
            } catch {}
        }
    } else if (win.__supratubeAv1Hw !== true) {
        win.__supratubeAv1Hw = false;
    }
    return win.__supratubeAv1Hw;
}

function resolveYtOptimizerEnabled(settings) {
    if (settings && typeof settings === 'object') {
        if (settings.enabled === false) return false;
        if ('ytOptimizer' in settings) return settings.ytOptimizer !== false;
        if (settings.platformLite === false && settings.shortsBoost === false && settings.watchBoost === false) {
            return false;
        }
    }
    return true;
}

function applyOptimizerFlags(win = typeof window !== 'undefined' ? window : null) {
    if (!win) return false;
    let updated = false;
    const targets = [
        win?.ytcfg?.data_?.EXPERIMENT_FLAGS,
        win?.yt?.config_?.EXPERIMENT_FLAGS
    ];
    for (let i = 0; i < targets.length; i++) {
        const flags = targets[i];
        if (!flags || typeof flags !== 'object') continue;
        try {
            Object.assign(flags, YT_OPT_FLAGS);
            updated = true;
        } catch {}
    }
    return updated;
}

function injectOptimizerStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || doc.getElementById?.(YT_OPT_CSS_ID)) return false;
    const target = doc.head || doc.documentElement;
    if (!target || typeof doc.createElement !== 'function') return false;
    const style = doc.createElement('style');
    style.id = YT_OPT_CSS_ID;
    style.textContent = YT_OPT_CSS;
    target.appendChild?.(style);
    return true;
}

function bindOptFlag(win, isEnabled) {
    if (typeof isEnabled === 'function') {
        win.__supratubeYtOptEnabled = isEnabled;
    } else if (typeof win.__supratubeYtOptEnabled !== 'function') {
        win.__supratubeYtOptEnabled = () => false;
    }
    return () => {
        try { return Boolean(win.__supratubeYtOptEnabled?.()); } catch { return false; }
    };
}

function installFastCodecGuard({
    win = typeof window !== 'undefined' ? window : null,
    isEnabled
} = {}) {
    if (!win) return false;
    const isOn = bindOptFlag(win, isEnabled);
    detectAv1HardwareSupport(win);
    if (win.__supratubeFastCodecGuard) return false;

    const shouldDropAv1 = type => isOn() && win.__supratubeAv1Hw === false && AV1_CODEC_RE.test(String(type || ''));
    let patched = false;

    for (const msName of ['MediaSource', 'ManagedMediaSource']) {
        try {
            const ms = win[msName];
            if (ms && typeof ms.isTypeSupported === 'function' && !ms.isTypeSupported.__supratubeAv1Guard) {
                const origIsType = ms.isTypeSupported.bind(ms);
                const wrappedIsType = function (type) {
                    if (shouldDropAv1(type)) return false;
                    return origIsType(type);
                };
                wrappedIsType.__supratubeAv1Guard = true;
                ms.isTypeSupported = wrappedIsType;
                patched = true;
            }
        } catch {}
    }

    try {
        const proto = win.HTMLMediaElement?.prototype;
        if (proto && typeof proto.canPlayType === 'function' && !proto.canPlayType.__supratubeAv1Guard) {
            const origCanPlay = proto.canPlayType;
            const wrappedCanPlay = function (type) {
                if (shouldDropAv1(type)) return '';
                return origCanPlay.apply(this, arguments);
            };
            wrappedCanPlay.__supratubeAv1Guard = true;
            proto.canPlayType = wrappedCanPlay;
            patched = true;
        }
    } catch {}

    if (patched) win.__supratubeFastCodecGuard = true;
    return patched;
}

function isYouTubeTelemetryUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return false;
    const u = rawUrl[0] === '/' ? `https://www.youtube.com${rawUrl}` : rawUrl;
    if (u.includes('googleads') || u.includes('doubleclick.net') || u.includes('play.google.com/log')) return true;
    if (u.includes('youtube.com/pagead/') || u.includes('youtube.com/ptracking')) return true;
    if (u.includes('youtube.com/youtubei/v1/log_event')) return true;
    if (u.includes('youtube.com/api/stats/qoe') || u.includes('youtube.com/api/stats/ads')) return true;
    return false;
}

function installTelemetrySilencer({
    win = typeof window !== 'undefined' ? window : null,
    isEnabled
} = {}) {
    if (!win) return false;
    const isOn = bindOptFlag(win, isEnabled);
    if (win.__supratubeTelemetrySilencer) return false;

    let patched = false;
    try {
        const nav = win.navigator;
        if (nav && typeof nav.sendBeacon === 'function' && !nav.sendBeacon.__supratubeTelGuard) {
            const origBeacon = nav.sendBeacon.bind(nav);
            const wrappedBeacon = function (url) {
                if (isOn() && isYouTubeTelemetryUrl(String(url || ''))) return true;
                return origBeacon.apply(nav, arguments);
            };
            wrappedBeacon.__supratubeTelGuard = true;
            nav.sendBeacon = wrappedBeacon;
            patched = true;
        }
    } catch {}

    try {
        const xhrProto = win.XMLHttpRequest?.prototype;
        if (xhrProto && typeof xhrProto.open === 'function' && !xhrProto.open.__supratubeTelGuard) {
            const origOpen = xhrProto.open;
            const wrappedOpen = function (method, url) {
                this.__stSkipTelemetry = isOn() && isYouTubeTelemetryUrl(String(url || ''));
                return origOpen.apply(this, arguments);
            };
            wrappedOpen.__supratubeTelGuard = true;
            xhrProto.open = wrappedOpen;
            patched = true;
        }
        if (xhrProto && typeof xhrProto.send === 'function' && !xhrProto.send.__supratubeTelSendGuard) {
            const origSend = xhrProto.send;
            const wrappedSend = function () {
                if (this.__stSkipTelemetry) {
                    const self = this;
                    try {
                        Object.defineProperties(self, {
                            readyState: { value: 4, configurable: true },
                            status: { value: 200, configurable: true },
                            statusText: { value: 'OK', configurable: true },
                            response: { value: '', configurable: true },
                            responseText: { value: '', configurable: true }
                        });
                    } catch {}
                    Promise.resolve().then(() => {
                        for (const evType of ['readystatechange', 'load', 'loadend']) {
                            try {
                                const ev = typeof win.Event === 'function' ? new win.Event(evType) : { type: evType };
                                if (typeof self.dispatchEvent === 'function') self.dispatchEvent(ev);
                                else if (typeof self[`on${evType}`] === 'function') self[`on${evType}`](ev);
                            } catch {}
                        }
                    });
                    return;
                }
                return origSend.apply(this, arguments);
            };
            wrappedSend.__supratubeTelSendGuard = true;
            xhrProto.send = wrappedSend;
            patched = true;
        }
    } catch {}

    try {
        if (typeof win.fetch === 'function' && !win.fetch.__supratubeTelGuard) {
            const origFetch = win.fetch.bind(win);
            const wrappedFetch = function (input) {
                try {
                    const url = typeof input === 'string' ? input : (input?.url || '');
                    if (isOn() && isYouTubeTelemetryUrl(String(url || ''))) {
                        const emptyResp = typeof win.Response === 'function'
                            ? new win.Response('', { status: 204 })
                            : { ok: true, status: 204, text: async () => '', json: async () => ({}) };
                        return Promise.resolve(emptyResp);
                    }
                } catch {}
                return origFetch.apply(win, arguments);
            };
            wrappedFetch.__supratubeTelGuard = true;
            win.fetch = wrappedFetch;
            patched = true;
        }
    } catch {}

    if (patched) win.__supratubeTelemetrySilencer = true;
    return patched;
}

// Solo frena temporizadores <16ms en pestañas ocultas; en primer plano no interfiere con el reproductor.
function installHiddenTabTimerThrottle({
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    isEnabled
} = {}) {
    if (!win || typeof win.setTimeout !== 'function' || typeof win.setInterval !== 'function') {
        return false;
    }
    const isOn = bindOptFlag(win, isEnabled);
    if (win.__supratubeHiddenTimerThrottle) return false;

    const wrapTimer = origFn => {
        const wrapped = function (fn, delay) {
            const ctx = this == null ? win : this;
            const ms = Number(delay) || 0;
            if (doc?.hidden && typeof fn === 'function' && ms > 0 && ms < 16 && ms !== 17000 && isOn()) {
                const nextArgs = Array.prototype.slice.call(arguments);
                nextArgs[1] = 100;
                return origFn.apply(ctx, nextArgs);
            }
            return origFn.apply(ctx, arguments);
        };
        try { wrapped.toString = origFn.toString.bind(origFn); } catch {}
        return wrapped;
    };

    win.setTimeout = wrapTimer(win.setTimeout);
    win.setInterval = wrapTimer(win.setInterval);
    win.__supratubeHiddenTimerThrottle = true;
    return true;
}

// Desactivado para no eliminar iframes internos que YouTube necesita durante el arranque.
function installBlankIframeCleaner() {
    return false;
}

function injectFastPreconnect(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc?.head || typeof doc.createElement !== 'function') return 0;
    const origins = ['https://i.ytimg.com', 'https://yt3.ggpht.com'];
    let added = 0;
    for (let i = 0; i < origins.length; i++) {
        const href = origins[i];
        try {
            if (doc.querySelector?.(`link[data-supratube-preconnect="1"][href="${href}"]`)) continue;
            const link = doc.createElement('link');
            link.rel = 'preconnect';
            link.href = href;
            link.crossOrigin = 'anonymous';
            link.setAttribute?.('data-supratube-preconnect', '1');
            doc.head.appendChild?.(link);
            added++;
        } catch {}
    }
    return added;
}

function reclaimOffscreenShorts(doc = typeof document !== 'undefined' ? document : null, { maxDistance = 2 } = {}) {
    if (!doc?.querySelectorAll) return { total: 0, hidden: 0, paused: 0, evicted: 0 };
    const reels = doc.querySelectorAll('ytd-reel-video-renderer');
    const total = reels?.length || 0;
    if (!total) return { total: 0, hidden: 0, paused: 0, evicted: 0 };

    let activeIdx = -1;
    for (let i = 0; i < total; i++) {
        if (reels[i]?.hasAttribute?.('is-active')) {
            activeIdx = i;
            break;
        }
    }
    if (activeIdx < 0) return { total, hidden: 0, paused: 0, evicted: 0 };

    let hidden = 0;
    let paused = 0;
    let evicted = 0;
    for (let i = 0; i < total; i++) {
        const el = reels[i];
        if (!el) continue;
        const dist = Math.abs(i - activeIdx);
        if (dist > maxDistance) {
            if (el.style) el.style.visibility = 'hidden';
            if (el.dataset) el.dataset.stReclaimed = '1';
            hidden++;
            if (typeof el.querySelectorAll === 'function') {
                const imgs = el.querySelectorAll('img') || [];
                for (let k = 0; k < imgs.length; k++) {
                    const img = imgs[k];
                    if (!img) continue;
                    try {
                        img.decoding = 'async';
                        img.loading = 'lazy';
                    } catch {}
                }
            }
        } else if (el.dataset?.stReclaimed === '1') {
            if (el.style) el.style.visibility = '';
            delete el.dataset.stReclaimed;
        }
        if (i !== activeIdx && typeof el.querySelectorAll === 'function') {
            const videos = el.querySelectorAll('video') || [];
            for (let j = 0; j < videos.length; j++) {
                const v = videos[j];
                if (!v || v.closest?.('#shorts-player')) continue;
                if (!v.paused) {
                    try {
                        v.pause?.();
                        paused++;
                    } catch {}
                }
                if (dist > maxDistance + 2) {
                    const curSrc = v.getAttribute?.('src') || v.src || '';
                    if (curSrc) {
                        try {
                            v.removeAttribute?.('src');
                            v.load?.();
                            evicted++;
                        } catch {}
                    }
                }
            }
        }
    }
    return { total, hidden, paused, evicted };
}

function warmAdjacentShorts(doc = typeof document !== 'undefined' ? document : null, { lookahead = 2 } = {}) {
    if (!doc?.querySelectorAll) return { warmedReels: 0, warmedImages: 0, warmedVideos: 0 };
    const reels = doc.querySelectorAll('ytd-reel-video-renderer, ytd-reel-video-renderer-cow');
    const total = reels?.length || 0;
    if (!total) return { warmedReels: 0, warmedImages: 0, warmedVideos: 0 };

    let activeIdx = -1;
    for (let i = 0; i < total; i++) {
        if (reels[i]?.hasAttribute?.('is-active')) {
            activeIdx = i;
            break;
        }
    }
    if (activeIdx < 0) return { warmedReels: 0, warmedImages: 0, warmedVideos: 0 };

    let warmedReels = 0;
    let warmedImages = 0;
    let warmedVideos = 0;
    const endIdx = Math.min(total - 1, activeIdx + Math.max(1, lookahead));
    for (let i = activeIdx + 1; i <= endIdx; i++) {
        const el = reels[i];
        if (!el) continue;
        warmedReels++;
        if (el.dataset?.stReclaimed === '1') {
            if (el.style) el.style.visibility = '';
            delete el.dataset.stReclaimed;
        } else if (el.style?.visibility === 'hidden') {
            el.style.visibility = '';
        }
        if (i === activeIdx + 1 && typeof el.querySelectorAll === 'function') {
            const imgs = el.querySelectorAll('img') || [];
            for (let k = 0; k < imgs.length; k++) {
                const img = imgs[k];
                if (!img) continue;
                try {
                    img.decoding = 'async';
                    img.loading = 'eager';
                    img.setAttribute?.('fetchpriority', 'high');
                    warmedImages++;
                } catch {}
            }
            const videos = el.querySelectorAll('video') || [];
            for (let j = 0; j < videos.length; j++) {
                const v = videos[j];
                if (!v) continue;
                const src = v.getAttribute?.('src') || v.currentSrc || v.src || '';
                if (!src) continue;
                try {
                    if (v.preload !== 'auto') {
                        v.preload = 'auto';
                        warmedVideos++;
                    }
                } catch {}
            }
        }
    }
    return { warmedReels, warmedImages, warmedVideos };
}

function ensureShortsVideoPlaying({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    videoId = ''
} = {}) {
    const vid = String(videoId || '').trim();
    if (!doc || !win || !vid) return () => {};

    const guard = win.__supratubeShortsPlayGuard || (win.__supratubeShortsPlayGuard = {
        timers: [],
        activeVid: '',
        cancelAll: () => {}
    });
    if (guard.activeVid === vid && guard.timers.length > 0) {
        return guard.cancelAll;
    }
    const clearT = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;
    const setT = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
    for (let i = 0; i < guard.timers.length; i++) {
        try { clearT(guard.timers[i]); } catch {}
    }
    guard.timers.length = 0;
    guard.activeVid = vid;

    let canceled = false;
    const cancelAll = () => {
        canceled = true;
        for (let i = 0; i < guard.timers.length; i++) {
            try { clearT(guard.timers[i]); } catch {}
        }
        guard.timers.length = 0;
        if (guard.activeVid === vid) guard.activeVid = '';
    };
    guard.cancelAll = cancelAll;

    const findShortsPlayer = () => {
        const p1 = doc.querySelector?.('ytd-reel-video-renderer[is-active] #shorts-player');
        if (p1 && p1.isConnected !== false) return p1;
        const p2 = doc.getElementById?.('shorts-player');
        if (p2 && p2.isConnected !== false && !p2.hidden && !p2.closest?.('[hidden]')) return p2;
        return null;
    };

    const runCheck = () => {
        if (canceled || doc.hidden) return;
        const path = String(win.location?.pathname || '');
        if (!path.startsWith('/shorts/')) {
            cancelAll();
            return;
        }
        const player = findShortsPlayer();
        const video = player?.querySelector?.('video') || null;
        if (!player || !video) return;

        const playerVid = player.getVideoData?.()?.video_id || '';
        if (playerVid && playerVid !== vid) return;

        const curTime = Number(video.currentTime) || 0;
        const readyState = Number(video.readyState) || 0;
        const playerState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
        const userPaused = video.dataset?.stUserPaused === '1' || (playerState === 2 && curTime > 0.25);
        if (userPaused) {
            cancelAll();
            return;
        }
        if (!video.paused && (readyState >= 2 || curTime > 0)) {
            cancelAll();
            return;
        }
        if (curTime === 0 && (readyState < 2 || video.paused)) {
            try { player.playVideo?.(); } catch {}
            try {
                const p = video.play?.();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch {}
        }
    };

    for (const ms of [450, 1150]) {
        const tid = setT(runCheck, ms);
        if (typeof tid?.unref === 'function') tid.unref();
        guard.timers.push(tid);
    }

    return cancelAll;
}

function restoreReclaimedShorts(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc?.querySelectorAll) return 0;
    const nodes = doc.querySelectorAll('[data-st-reclaimed="1"]') || [];
    let restored = 0;
    for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!el) continue;
        if (el.style) el.style.visibility = '';
        if (el.dataset) delete el.dataset.stReclaimed;
        restored++;
    }
    return restored;
}

function reclaimYouTubeMedia(doc = typeof document !== 'undefined' ? document : null, { isShorts = false } = {}) {
    if (!doc) return { shorts: null, warmed: null, paused: 0, lcpTagged: false, imgsTagged: 0 };
    if (isShorts) {
        const shorts = reclaimOffscreenShorts(doc);
        const warmed = warmAdjacentShorts(doc);
        return { shorts, warmed, paused: shorts.paused, lcpTagged: false, imgsTagged: warmed.warmedImages };
    }
    let paused = 0;
    let lcpTagged = false;
    let imgsTagged = 0;
    try {
        const thumb = doc.querySelector?.('.ytp-cued-thumbnail-overlay-image');
        if (thumb && typeof thumb.setAttribute === 'function' && thumb.getAttribute?.('fetchpriority') !== 'high') {
            thumb.setAttribute('fetchpriority', 'high');
            thumb.setAttribute('loading', 'eager');
            lcpTagged = true;
        }
    } catch {}
    try {
        const previews = doc.querySelectorAll?.('ytd-channel-video-player-renderer video, ytd-video-preview video') || [];
        for (let i = 0; i < previews.length; i++) {
            const v = previews[i];
            if (!v || v.closest?.('#movie_player')) continue;
            if (!v.paused) {
                try {
                    v.pause?.();
                    paused++;
                } catch {}
            }
        }
    } catch {}
    try {
        const imgs = doc.querySelectorAll?.('ytd-browse img, ytd-search img, ytd-watch-next-secondary-results-renderer img, ytd-comments img') || [];
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            if (!img) continue;
            if (img.closest?.('#movie_player, #shorts-player') || img.classList?.contains?.('ytp-cued-thumbnail-overlay-image')) {
                continue;
            }
            let changed = false;
            try {
                if (img.decoding !== 'async') { img.decoding = 'async'; changed = true; }
                if (img.loading !== 'lazy') { img.loading = 'lazy'; changed = true; }
            } catch {}
            if (changed) imgsTagged++;
        }
    } catch {}
    return { shorts: null, paused, lcpTagged, imgsTagged };
}

const YOU_THERE_RE = /sigues\s+ah[ií]|seguir\s+viendo|continue\s+watching|video\s+paused|v[ií]deo\s+en\s+pausa|still\s+watching|are\s+you\s+still\s+there|вы\s+ещ[её]\s+здесь|还在观看|視聴を続けますか/i;

function isDialogVisible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    const hiddenAttr = el.getAttribute?.('hidden');
    if (hiddenAttr !== null && hiddenAttr !== undefined) return false;
    if (String(el.getAttribute?.('aria-hidden') || '').toLowerCase() === 'true') return false;
    const styleDisplay = String(el.style?.display || '').toLowerCase();
    if (styleDisplay === 'none') return false;
    if (el.closest?.('[hidden]')) return false;
    if (typeof el.tagName === 'string' && el.tagName.toUpperCase() === 'TP-YT-PAPER-DIALOG') {
        const hasOpened = typeof el.hasAttribute === 'function' ? el.hasAttribute('opened') : Boolean(el.opened);
        const ariaModal = String(el.getAttribute?.('aria-modal') || '').toLowerCase() === 'true';
        if (!hasOpened && !ariaModal && styleDisplay === '') {
            if (!el.querySelector?.('yt-confirm-dialog-renderer')) return false;
        }
    }
    return true;
}

function isYouThereDialog(el) {
    if (!isDialogVisible(el)) return false;
    const dialogStyle = String(el.getAttribute?.('dialog-style') || '');
    const cls = String(el.className || '');
    if (/YOU_THERE/i.test(dialogStyle) || /you-there/i.test(cls)) return true;
    const txt = String(el.textContent || '');
    return YOU_THERE_RE.test(txt);
}

function hasVisibleConfirmOrYouThereDialog(doc) {
    if (!doc?.querySelectorAll) return false;
    const nodes = doc.querySelectorAll('yt-confirm-dialog-renderer, tp-yt-paper-dialog:not([hidden]), yt-dialog-view-model') || [];
    for (let i = 0; i < nodes.length; i++) {
        if (isDialogVisible(nodes[i])) return true;
    }
    return false;
}

function dismissYouTherePrompt(
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    { player = null, video = null } = {}
) {
    if (!doc || !win) return false;
    try { win._lact = Date.now(); } catch {}

    const nodes = doc.querySelectorAll?.('yt-confirm-dialog-renderer, tp-yt-paper-dialog:not([hidden]), yt-dialog-view-model') || [];
    let target = null;
    for (let i = 0; i < nodes.length; i++) {
        if (isYouThereDialog(nodes[i])) {
            target = nodes[i];
            break;
        }
    }
    if (!target) return false;

    const now = Date.now();
    const lastAt = Number(win.__supratubeLastYouThereAt || 0);
    if (lastAt && now - lastAt < 1500) {
        return false;
    }

    const confirmBtn =
        target.querySelector?.('#confirm-button button, #confirm-button yt-button-shape button, #confirm-button, button[aria-label="Sí"], button[aria-label="Yes"]') ||
        null;
    if (!confirmBtn) return false;

    try { win.__supratubeLastYouThereAt = now; } catch {}
    try { confirmBtn.click?.(); } catch {}

    const activePlayer = player || doc.querySelector?.('ytd-watch-flexy:not([hidden]) #movie_player') || doc.getElementById?.('movie_player');
    const activeVideo = video || activePlayer?.querySelector?.('video') || doc.querySelector?.('video.html5-main-video, video');
    const setT = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : (typeof setTimeout === 'function' ? setTimeout : null);
    if (setT) {
        setT(() => {
            try {
                const openDialogs = doc.querySelectorAll?.('tp-yt-paper-dialog[opened]:not([hidden])') || [];
                let anyOpen = false;
                for (let i = 0; i < openDialogs.length; i++) {
                    if (isDialogVisible(openDialogs[i])) {
                        anyOpen = true;
                        break;
                    }
                }
                if (!anyOpen) {
                    const backdrops = doc.querySelectorAll?.('tp-yt-iron-overlay-backdrop[opened]') || [];
                    for (let i = 0; i < backdrops.length; i++) {
                        try { backdrops[i].removeAttribute?.('opened'); } catch {}
                        try { backdrops[i].remove?.(); } catch {}
                    }
                }
                if (activeVideo && activeVideo.paused && !activeVideo.ended && activeVideo.dataset?.stUserPaused !== '1') {
                    try { activePlayer?.playVideo?.(); } catch {}
                    try {
                        const p = activeVideo.play?.();
                        if (p && typeof p.catch === 'function') p.catch(() => {});
                    } catch {}
                }
            } catch {}
        }, 180);
    }
    return true;
}

function ensureWatchPlayerReady({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    videoId = ''
} = {}) {
    const vid = String(videoId || '').trim();
    if (!doc || !win || !vid) return () => {};

    const guard = win.__supratubeSpaWatchGuard || (win.__supratubeSpaWatchGuard = {
        kickedVids: new Set(),
        timers: [],
        activeVid: '',
        cancelAll: () => {}
    });
    if (guard.activeVid === vid && guard.timers.length > 0) {
        return guard.cancelAll;
    }
    for (let i = 0; i < guard.timers.length; i++) {
        try { (win.clearTimeout || clearTimeout)(guard.timers[i]); } catch {}
    }
    guard.timers.length = 0;
    guard.activeVid = vid;

    let canceled = false;
    const setT = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
    const clearT = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;

    const getUrlVid = () => {
        try {
            const href = String(win.location?.href || '');
            const m = href.match(/[?&]v=([^&#]{11})/);
            return m ? m[1] : '';
        } catch {
            return '';
        }
    };

    const findVisibleWatchPlayer = () => {
        const p1 = doc.querySelector?.('ytd-watch-flexy:not([hidden]) #movie_player');
        if (p1 && p1.isConnected !== false) return p1;
        const p2 = doc.getElementById?.('movie_player');
        if (p2 && p2.isConnected !== false && !p2.hidden && !p2.closest?.('[hidden]')) return p2;
        return null;
    };

    const cancelAll = () => {
        canceled = true;
        for (let i = 0; i < guard.timers.length; i++) {
            try { clearT(guard.timers[i]); } catch {}
        }
        guard.timers.length = 0;
        if (guard.activeVid === vid) guard.activeVid = '';
    };
    guard.cancelAll = cancelAll;

    const runCheck = stageMs => {
        if (canceled || doc.hidden) return;
        const path = String(win.location?.pathname || '');
        if (!path.startsWith('/watch')) return;
        const curVid = getUrlVid();
        if (curVid && !vid.startsWith(curVid) && !curVid.startsWith(vid)) return;

        const player = findVisibleWatchPlayer();
        const video = player?.querySelector?.('video') || null;
        if (hasVisibleConfirmOrYouThereDialog(doc)) {
            dismissYouTherePrompt(doc, win, { player, video });
            return;
        }
        if ((player?.classList?.contains?.('paused-mode') || video?.dataset?.stUserPaused === '1') && video?.currentSrc) {
            cancelAll();
            return;
        }
        const playerVid = player?.getVideoData?.()?.video_id || '';
        const hasErrorUi = Boolean(
            doc.querySelector?.('yt-playability-error-supported-renderers#error-screen, #movie_player > .ytp-error') ||
            player?.querySelector?.('.ytp-error, yt-playability-error-supported-renderers')
        );
        if (hasErrorUi) {
            cancelAll();
            return;
        }

        const hasControls = Boolean(player?.querySelector?.('.ytp-chrome-bottom'));
        const hasCuedThumb = Boolean(hasControls && player?.querySelector?.('.ytp-cued-thumbnail-overlay-image'));
        const videoWidth = Number(video?.videoWidth) || 0;
        const isLoaded = Boolean(
            player && video &&
            (!playerVid || playerVid === vid) &&
            (
                video.readyState >= 2 ||
                video.currentTime > 0 ||
                videoWidth > 0 ||
                (hasCuedThumb && player.classList?.contains?.('unstarted-mode'))
            )
        );
        if (isLoaded) {
            cancelAll();
            return;
        }

        const isMissingOrCollapsed = !player || !video || (typeof player.clientHeight === 'number' && player.clientHeight === 0);
        const isEmptyBlackPlayer = Boolean(
            player && video &&
            video.readyState === 0 &&
            !video.currentSrc &&
            !video.src &&
            videoWidth === 0
        );
        const isStalePlayer = Boolean(player && playerVid && playerVid !== vid);
        const isUnmountedShell = Boolean(
            player && !hasControls &&
            (!video || (video.readyState === 0 && videoWidth === 0))
        );
        const isBlankOrStuck = isMissingOrCollapsed || isEmptyBlackPlayer || isStalePlayer || isUnmountedShell;

        const getListId = () => {
            try {
                const href = String(win.location?.href || '');
                const m = href.match(/[?&]list=([^&#]+)/);
                return m ? decodeURIComponent(m[1]) : '';
            } catch {
                return '';
            }
        };

        const kickPlayer = () => {
            let kicked = false;
            const listId = getListId();
            const callLoad = target => {
                if (typeof target?.loadVideoById !== 'function') return false;
                try {
                    if (listId) target.loadVideoById({ videoId: vid, list: listId, listType: 'playlist' });
                    else target.loadVideoById(vid);
                    return true;
                } catch {
                    try {
                        target.loadVideoById(vid);
                        return true;
                    } catch {
                        return false;
                    }
                }
            };
            if (player && callLoad(player)) {
                kicked = true;
                try { player.playVideo?.(); } catch {}
            }
            if (!kicked) {
                try {
                    const ytdPlayer = doc.querySelector?.('ytd-watch-flexy:not([hidden]) ytd-player, ytd-player');
                    const inner = ytdPlayer?.getPlayer?.() || ytdPlayer?.player_ || null;
                    if (callLoad(inner)) {
                        inner.playVideo?.();
                        kicked = true;
                    }
                } catch {}
            }
            return kicked;
        };

        if (stageMs <= 1400) {
            const allowEarlyStale = !getListId();
            if (!guard.kickedVids.has(vid) && ((allowEarlyStale && isStalePlayer) || isEmptyBlackPlayer || isUnmountedShell)) {
                guard.kickedVids.add(vid);
                kickPlayer();
            }
            return;
        }

        if (stageMs <= 2200) {
            if (isBlankOrStuck) {
                kickPlayer();
                try {
                    if (typeof win.Event === 'function') {
                        win.dispatchEvent?.(new win.Event('resize'));
                    }
                } catch {}
            }
            return;
        }
    };

    const stages = [650, 1400, 2200];
    for (let i = 0; i < stages.length; i++) {
        const ms = stages[i];
        const tid = setT(() => runCheck(ms), ms);
        if (typeof tid?.unref === 'function') tid.unref();
        guard.timers.push(tid);
    }

    return cancelAll;
}

function createFramePressureMonitor({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null,
    lateMs = 20,
    windowSize = 60,
    strainedAt = 12,
    easedAt = 3,
    holdMs = 20000,
    nowFn = Date.now
} = {}) {
    const recent = [];
    let lateCount = 0;
    let strained = false;
    let strainedSince = 0;
    let rafId = null;
    let lastTs = 0;
    let running = false;

    const syncDataset = () => {
        try {
            const ds = doc?.documentElement?.dataset;
            if (!ds) return;
            if (strained) ds.supratubeFramePressure = '1';
            else delete ds.supratubeFramePressure;
        } catch {}
    };

    const recordFrame = (isLate, now = nowFn()) => {
        const flag = Boolean(isLate);
        recent.push(flag);
        if (flag) lateCount++;
        if (recent.length > windowSize && recent.shift()) lateCount--;
        if (!strained && recent.length === windowSize && lateCount >= strainedAt) {
            strained = true;
            strainedSince = now;
            syncDataset();
        } else if (strained && lateCount <= easedAt && now - strainedSince >= holdMs) {
            strained = false;
            strainedSince = 0;
            syncDataset();
        }
        return strained;
    };

    const onFrame = ts => {
        if (!running) return;
        if (lastTs > 0) {
            const delta = ts - lastTs;
            if (delta > 0 && delta <= 250) {
                recordFrame(delta > lateMs, nowFn());
            }
        }
        lastTs = ts;
        if (typeof win?.requestAnimationFrame === 'function') {
            rafId = win.requestAnimationFrame(onFrame);
        } else {
            running = false;
            rafId = null;
        }
    };

    const start = () => {
        if (running || typeof win?.requestAnimationFrame !== 'function') return false;
        running = true;
        lastTs = 0;
        rafId = win.requestAnimationFrame(onFrame);
        return true;
    };

    const stop = () => {
        running = false;
        lastTs = 0;
        if (rafId !== null && typeof win?.cancelAnimationFrame === 'function') {
            try { win.cancelAnimationFrame(rafId); } catch {}
        }
        rafId = null;
        strained = false;
        strainedSince = 0;
        syncDataset();
    };

    const reset = () => {
        recent.length = 0;
        lateCount = 0;
        strained = false;
        strainedSince = 0;
        lastTs = 0;
        syncDataset();
    };

    return {
        recordFrame,
        start,
        stop,
        reset,
        isStrained: () => strained
    };
}

function createSettledPlayback({ neededSec = 5, aheadSec = 10 } = {}) {
    let waiting = false;
    let settled = false;
    let prevPos = null;
    let progressSec = 0;

    return {
        start() {
            waiting = true;
            settled = false;
            prevPos = null;
            progressSec = 0;
        },
        stop() {
            waiting = false;
            prevPos = null;
            progressSec = 0;
        },
        isSettled: () => settled,
        observe({ position = 0, playing = false, buffering = false, decoded = false, bufferedEnd = 0, duration = 0 } = {}) {
            if (!waiting) return false;
            const pos = Number(position) || 0;
            const prev = prevPos;
            prevPos = pos;
            if (prev === null) return false;
            const advance = pos - prev;
            if (!playing || buffering || !decoded || advance < 0 || advance > 2) {
                progressSec = 0;
                return false;
            }
            progressSec += advance;
            if (progressSec < neededSec) return false;
            const dur = Number(duration) || 0;
            const bufEnd = Number(bufferedEnd) || 0;
            const toEnd = dur > 0 && bufEnd >= dur - 1;
            if (bufEnd - pos < aheadSec && !toEnd) return false;
            waiting = false;
            settled = true;
            return true;
        }
    };
}

function createLongPauseDetector({ afterMs = 30 * 60 * 1000, nowFn = Date.now } = {}) {
    let pausedAt = null;
    let pausedVid = '';

    return {
        observe({ playing = false, videoId = '' } = {}) {
            const vid = String(videoId || '');
            if (!vid) return false;
            if (!playing) {
                if (pausedVid !== vid) {
                    pausedVid = vid;
                    pausedAt = nowFn();
                }
                return false;
            }
            if (pausedVid === vid && pausedAt !== null) {
                const elapsed = nowFn() - pausedAt;
                pausedAt = null;
                pausedVid = '';
                return elapsed >= afterMs;
            }
            pausedAt = null;
            pausedVid = '';
            return false;
        },
        reset() {
            pausedAt = null;
            pausedVid = '';
        }
    };
}

function createResumePoint({ windowMs = 15000, nowFn = Date.now } = {}) {
    let position = 0;
    let observedAt = null;
    let beforeJump = null;
    let jumpedAt = null;

    return {
        start(initialPos = 0) {
            position = Math.max(0, Number(initialPos) || 0);
            observedAt = null;
            beforeJump = null;
            jumpedAt = null;
        },
        observe(nextPos = 0, rate = 1) {
            const now = nowFn();
            const pos = Math.max(0, Number(nextPos) || 0);
            if (observedAt !== null) {
                const elapsedSec = Math.max(0, (now - observedAt) / 1000);
                const allowed = elapsedSec * (Number(rate) || 1) + 2;
                const recentJump = jumpedAt !== null && now - jumpedAt <= windowMs;
                if (pos - position > allowed && !recentJump) {
                    beforeJump = position;
                    jumpedAt = now;
                }
            }
            position = pos;
            observedAt = now;
        },
        current: () => position,
        beforeFailure() {
            if (jumpedAt === null || nowFn() - jumpedAt > windowMs || beforeJump === null) {
                return position;
            }
            return beforeJump;
        }
    };
}

function endedEarly(position, duration) {
    const pos = Number(position) || 0;
    const dur = Number(duration) || 0;
    return dur > 30 && pos > 0 && pos < dur - 5;
}

function createPlaybackRecovery({
    maxAttempts = 3,
    windowMs = 120000,
    stallTimeoutMs = 20000,
    nowFn = Date.now
} = {}) {
    const attempts = [];
    let pendingPos = null;
    let observedAt = null;
    let advancedAt = null;
    let progressSec = 0;

    const cancelPending = () => {
        pendingPos = null;
        observedAt = null;
        advancedAt = null;
        progressSec = 0;
    };

    const reset = () => {
        attempts.length = 0;
        cancelPending();
    };

    return {
        tryAttempt(position = 0) {
            const now = nowFn();
            while (attempts.length && now - attempts[0] > windowMs) {
                attempts.shift();
            }
            if (attempts.length >= maxAttempts) return false;
            attempts.push(now);
            pendingPos = Math.max(0, Number(position) || 0);
            observedAt = now;
            advancedAt = now;
            progressSec = 0;
            return true;
        },
        observeProgress({ position = 0, playing = false, buffering = false, decoded = false, rate = 1 } = {}) {
            if (pendingPos === null) return false;
            const now = nowFn();
            const pos = Math.max(0, Number(position) || 0);
            const elapsedSec = observedAt !== null ? Math.max(0, (now - observedAt) / 1000) : 0;
            const advance = pos - pendingPos;
            pendingPos = pos;
            observedAt = now;
            const maxAdvance = elapsedSec * (Number(rate) || 1) + 0.5;
            if (!playing || buffering || !decoded || advance < 0 || advance > maxAdvance) {
                progressSec = 0;
                return false;
            }
            if (advance === 0) return false;
            advancedAt = now;
            progressSec += advance;
            if (progressSec < 10) return false;
            reset();
            return true;
        },
        isStalled: () => pendingPos !== null && advancedAt !== null && nowFn() - advancedAt >= stallTimeoutMs,
        awaitingProgress: () => pendingPos !== null,
        cancelPending,
        reset
    };
}

function createYouTubeOptimizerController({
    doc = typeof document !== 'undefined' ? document : null,
    win = typeof window !== 'undefined' ? window : null
} = {}) {
    let enabledFlag = true;
    let lastReclaimAt = 0;
    const isEnabled = () => enabledFlag;
    const framePressure = createFramePressureMonitor({ doc, win });

    const disableUi = () => {
        framePressure.stop();
        try {
            if (doc?.documentElement?.dataset) {
                delete doc.documentElement.dataset.supratubeYtOpt;
            }
        } catch {}
        restoreReclaimedShorts(doc);
    };

    return {
        framePressure,
        tick({ enabled = true, pathname = '', force = false } = {}) {
            enabledFlag = enabled !== false;
            if (!enabledFlag) {
                disableUi();
                return false;
            }
            const curPath = String(pathname || win?.location?.pathname || '');
            const isShorts = curPath.startsWith('/shorts/');
            try {
                if (doc?.documentElement?.dataset) {
                    doc.documentElement.dataset.supratubeYtOpt = '1';
                }
            } catch {}
            injectOptimizerStyles(doc);
            injectFastPreconnect(doc);
            applyOptimizerFlags(win);
            installFastCodecGuard({ win, isEnabled });
            installTelemetrySilencer({ win, isEnabled });
            installHiddenTabTimerThrottle({ win, doc, isEnabled });
            installBlankIframeCleaner({ win, doc, isEnabled });
            framePressure.start();
            if (!isShorts) restoreReclaimedShorts(doc);
            const now = Date.now();
            const intervalMs = isShorts ? 2000 : 3500;
            if (force || now - lastReclaimAt >= intervalMs) {
                lastReclaimAt = now;
                reclaimYouTubeMedia(doc, { isShorts });
            }
            return true;
        },
        destroy() {
            enabledFlag = false;
            disableUi();
        }
    };
}

// --- main.js ---
installLayer0AdPrune(window);
installTimedtextMonitor(window);
injectAdStyles(document);

const resolveTdFactory = () =>
    typeof createTranscriptDownloadController === 'function'
        ? createTranscriptDownloadController
        : (typeof __supratubeTdExports !== 'undefined' ? __supratubeTdExports?.createTranscriptDownloadController : null);

const resolveOptFactory = () =>
    typeof createYouTubeOptimizerController === 'function'
        ? createYouTubeOptimizerController
        : null;

const resolveDearrowFactory = () =>
    typeof createDearrowController === 'function'
        ? createDearrowController
        : null;

const resolveYouThereFn = () =>
    typeof dismissYouTherePrompt === 'function'
        ? dismissYouTherePrompt
        : null;

const createSafeSettled = () =>
    typeof createSettledPlayback === 'function'
        ? createSettledPlayback()
        : { start() {}, stop() {}, isSettled: () => false, observe: () => false };

const createSafeLongPause = () =>
    typeof createLongPauseDetector === 'function'
        ? createLongPauseDetector()
        : { observe: () => false, reset() {} };

const createSafeResumePoint = () =>
    typeof createResumePoint === 'function'
        ? createResumePoint()
        : { start() {}, observe() {}, current: () => 0, beforeFailure: () => 0 };

const createSafeRecovery = () =>
    typeof createPlaybackRecovery === 'function'
        ? createPlaybackRecovery()
        : { tryAttempt: () => false, observeProgress: () => false, isStalled: () => false, awaitingProgress: () => false, cancelPending() {}, reset() {} };

const getBufferedEndAt = (video, pos) => {
    try {
        const ranges = video?.buffered;
        if (!ranges || !ranges.length) return 0;
        for (let i = 0; i < ranges.length; i++) {
            const s = Number(ranges.start(i)) || 0;
            const e = Number(ranges.end(i)) || 0;
            if (pos >= s - 0.5 && pos <= e + 0.5) return e;
        }
        return Number(ranges.end(ranges.length - 1)) || 0;
    } catch {
        return 0;
    }
};

const hasOpenConfirmDialog = doc => {
    try {
        const dlgs = doc?.querySelectorAll?.('yt-confirm-dialog-renderer, tp-yt-paper-dialog[opened]:not([hidden])') || [];
        for (let i = 0; i < dlgs.length; i++) {
            const d = dlgs[i];
            if (!d || d.hidden || d.style?.display === 'none' || d.closest?.('[hidden]')) continue;
            return true;
        }
    } catch {}
    return false;
};

const reloadPlayerAt = (player, vid, startSec) => {
    if (!player || !vid || typeof player.loadVideoById !== 'function') return false;
    let listId = '';
    try {
        const m = String(location?.href || '').match(/[?&]list=([^&#]+)/);
        if (m) listId = decodeURIComponent(m[1]);
    } catch {}
    const sec = Math.max(0, Math.floor(Number(startSec) || 0));
    try {
        if (listId) player.loadVideoById({ videoId: vid, startSeconds: sec, list: listId, listType: 'playlist' });
        else player.loadVideoById(vid, sec);
        return true;
    } catch {
        try {
            player.loadVideoById(vid, sec);
            return true;
        } catch {
            return false;
        }
    }
};

const isMasterOn = (settings = S.settings) => settings?.enabled !== false;

const isAdBlockOn = (settings = S.settings) =>
    isMasterOn(settings) && (
        typeof resolveAdBlockEnabled === 'function'
            ? resolveAdBlockEnabled(settings)
            : settings?.adSkip !== false
    );

const isYtOptEnabled = (settings = S.settings) =>
    isMasterOn(settings) && (
        typeof resolveYtOptimizerEnabled === 'function'
            ? resolveYtOptimizerEnabled(settings)
            : settings?.ytOptimizer !== false
    );

const resolveWatchReadyFn = () =>
    typeof ensureWatchPlayerReady === 'function'
        ? ensureWatchPlayerReady
        : null;

const resolveShortsReadyFn = () =>
    typeof ensureShortsVideoPlaying === 'function'
        ? ensureShortsVideoPlaying
        : null;

const S = {
    settings: readBridgeSettings(document),
    videoId: null,
    lastUrl: typeof location !== 'undefined' ? location.href : '',
    adState: { adSpeedActive: false, wasAdShowing: false, prevVolume: 1 },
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
    _observedPlayer: null,
    _video: null,
    _optCtrl: (() => {
        const fn = resolveOptFactory();
        return typeof fn === 'function'
            ? fn({ doc: document, win: window })
            : { tick() { return false; }, destroy() {} };
    })(),
    _dearrowCtrl: (() => {
        const fn = resolveDearrowFactory();
        return typeof fn === 'function'
            ? fn({ doc: document, win: window, requestFn: gmRequest })
            : { tick() { return false; }, restoreAll() {}, destroy() {} };
    })(),
    _settled: createSafeSettled(),
    _longPause: createSafeLongPause(),
    _resumePoint: createSafeResumePoint(),
    _recovery: createSafeRecovery(),
    _settledPretranscribedVid: '',
    _videoListened: false,
    _adObserver: null,
    _bodyObserver: null,
    _navObs: null,
    _obsWaitInterval: null,
    _mainInterval: null,
    _subTimers: [],
    _unsubSettings: null,
    _abortCtrl: typeof AbortController === 'function' ? new AbortController() : null,
    _tornDown: false,
    _suspended: false,
    _sbRafId: null,
    _skipRaf: false,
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
    S.adState.adSpeedActive = false;
    S.adState.wasAdShowing = false;
    S.qualityState.manualOverride = false;
    S.qualityState.lastFormatId = null;
    S.subsAppliedForVideo = null;
    S.subsUserTouchedVideo = null;
    S._subInFlight = null;
    S._lastAudioLang = null;
}

function runAdPass() {
    if (!isAdBlockOn()) return;
    const wasAdActive = Boolean(S.adState.adSpeedActive || S.adState.wasAdShowing);
    const p = getPlayer();
    const isAdShowingNow = Boolean(p?.classList?.contains?.('ad-showing') || p?.classList?.contains?.('ad-interrupting'));
    S.adState.wasAdShowing = isAdShowingNow;
    trySkipAd({
        enabled: true,
        player: p,
        video: getVideo(),
        state: S.adState,
        doc: document,
        win: window,
        videoId: getVideoId() || S.videoId
    });
    if (wasAdActive && !S.adState.adSpeedActive && !p?.classList?.contains?.('ad-showing') && !p?.classList?.contains?.('ad-interrupting')) {
        apply1080pQuality(p, S.qualityState, S.settings.auto1080p, { isShorts: isShortsUrl(location.pathname) });
        runSubtitlesForCurrentVideo();
    }
}

function scheduleAdSkip() {
    if (!isAdBlockOn() || S._skipRaf) return;
    S._skipRaf = true;
    requestAnimationFrame(() => {
        S._skipRaf = false;
        runAdPass();
    });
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
        if (!isShortsUrl(location.pathname) && !isYtOptEnabled() && (S.settings.transcriptDownload !== false || S.settings.autoSubtitles)) {
            prefetchTorrentAudioIndex({ videoId: vid, player: activePlayer, doc: document, win: window, requestFn: gmRequest });
            if (isTabVisible()) {
                startBackgroundAiPretranscribe({
                    player: activePlayer,
                    videoId: vid,
                    userLang: getEffectiveUserLang(),
                    asrEngine: S.settings?.asrEngine || 'auto',
                    aiAudioLang: S.settings?.aiAudioLang || 'auto',
                    aiTranslate: S.settings?.aiTranslate !== false,
                    aiTranslateLang: S.settings?.aiTranslateLang || 'auto',
                    doc: document,
                    win: window,
                    requestFn: gmRequest
                });
            }
        }
        if (applied) {
            S.subsAppliedForVideo = vid;
        }
    } finally {
        if (S._subInFlight === vid) S._subInFlight = null;
    }
}

function bindVideoEvents(video) {
    const evtOpts = S._abortCtrl?.signal ? { passive: true, signal: S._abortCtrl.signal } : { passive: true };
    video.addEventListener('ended', () => {
        if (S._suspended || !isMasterOn()) return;
        if (S.adState.adSpeedActive) {
            video.playbackRate = 1;
            video.muted = false;
            video.volume = S.adState.prevVolume;
            S.adState.adSpeedActive = false;
        }
    }, evtOpts);

    video.addEventListener('ratechange', () => {
        if (S._suspended || !isMasterOn()) return;
        const p = getPlayer();
        if (isAdBlockOn() && S.adState.adSpeedActive && p?.classList?.contains('ad-showing')) {
            if (video.playbackRate < 16) video.playbackRate = 16;
        }
    }, evtOpts);

    video.addEventListener('canplay', () => {
        if (S._suspended || !isMasterOn()) return;
        const p = getPlayer();
        apply1080pQuality(p, S.qualityState, S.settings.auto1080p, { isShorts: isShortsUrl(location.pathname) });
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

    video.addEventListener('timeupdate', () => {
        if (S._suspended || !isMasterOn()) return;
        if (
            S.videoId &&
            !video.paused &&
            video.currentTime > 0.5 &&
            video.readyState >= 3
        ) {
            try { window.__supratubeAntiAdblockRot?.markPlayable?.(S.videoId); } catch {}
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

function setupObservers() {
    const curPlayer = getPlayer();
    if (S._bodyObserver && S._adObserver && curPlayer && curPlayer.isConnected && S._observedPlayer === curPlayer) {
        return;
    }
    clearInterval(S._obsWaitInterval);
    S._obsWaitInterval = null;
    if (S._adObserver) { S._adObserver.disconnect(); S._adObserver = null; }
    if (S._bodyObserver) { S._bodyObserver.disconnect(); S._bodyObserver = null; }
    S._observedPlayer = null;

    let tries = 0;
    S._obsWaitInterval = setInterval(() => {
        if (S._tornDown) {
            clearInterval(S._obsWaitInterval);
            S._obsWaitInterval = null;
            return;
        }
        const player = getPlayer();
        if (!player && ++tries < 40) return;
        clearInterval(S._obsWaitInterval);
        S._obsWaitInterval = null;
        if (!player) return;

        const scheduleEnforceKill = () => {
            if (S._enforceTimer || S._tornDown) return;
            S._enforceTimer = setTimeout(() => {
                S._enforceTimer = null;
                if (!S._tornDown && isAdBlockOn()) {
                    dismissEnforcement(document, window, { player: getPlayer(), video: getVideo(), videoId: S.videoId });
                }
            }, 40);
        };

        S._adObserver = new MutationObserver(mutations => {
            if (!isAdBlockOn()) return;
            for (const m of mutations) {
                if (m.type === 'attributes' || m.addedNodes.length) {
                    scheduleAdSkip();
                    const target = m.target;
                    if (
                        target?.classList?.contains?.('ytp-error') ||
                        m.attributeName === 'player-unavailable' ||
                        Array.from(m.addedNodes || []).some(n => n?.nodeType === 1 && (n.classList?.contains?.('ytp-error') || n.tagName === 'YT-PLAYABILITY-ERROR-SUPPORTED-RENDERERS'))
                    ) {
                        scheduleEnforceKill();
                    }
                    return;
                }
            }
        });
        S._adObserver.observe(player, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'style']
        });
        S._observedPlayer = player;

        const obsRoot = document.documentElement || document.body;
        if (obsRoot) {
            const ENFORCE_TAGS = new Set([
                'YTD-ENFORCEMENT-MESSAGE-VIEW-MODEL',
                'TP-YT-PAPER-DIALOG',
                'YT-DIALOG-VIEW-MODEL',
                'YT-DIALOG-CONTAINER',
                'TP-YT-IRON-OVERLAY-BACKDROP',
                'YT-PLAYABILITY-ERROR-SUPPORTED-RENDERERS',
                'YT-NOTIFICATION-ACTION-RENDERER'
            ]);
            S._bodyObserver = new MutationObserver(mutations => {
                if (!isAdBlockOn() || isShortsUrl(location.pathname)) return;
                for (const m of mutations) {
                    if (m.type === 'attributes' && m.attributeName === 'player-unavailable') {
                        scheduleEnforceKill();
                        return;
                    }
                    for (const node of m.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        const directMatch =
                            ENFORCE_TAGS.has(node.tagName) ||
                            node.classList?.contains?.('ytp-error') ||
                            node.getAttribute?.('role') === 'dialog';
                        if (directMatch) {
                            scheduleEnforceKill();
                            return;
                        }
                        if (
                            (node.tagName === 'YTD-POPUP-CONTAINER' || node.tagName === 'YTD-WATCH-FLEXY') &&
                            node.querySelector?.('ytd-enforcement-message-view-model, tp-yt-paper-dialog, yt-dialog-view-model, .ytp-error')
                        ) {
                            scheduleEnforceKill();
                            return;
                        }
                    }
                }
            });
            S._bodyObserver.observe(obsRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['player-unavailable'] });
        }
    }, 250);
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
        if (S.sbState.mutedSegUuid) {
            const oldVid = S._video || getVideo();
            if (oldVid) {
                try {
                    oldVid.muted = false;
                    oldVid.volume = S.sbState.prevVolume;
                } catch {}
            }
            S.sbState.mutedSegUuid = null;
        }
        S.sbSegments = [];
        S.sbVideoId = null;
        S.sbState.lastSkippedUuid = null;
        refreshProgressBar();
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
            S._settled.start();
            S._resumePoint.start(0);
            S._recovery.reset();
            S._longPause.reset();
            S._settledPretranscribedVid = '';
            loadSponsorForVideo(vid);
            ensureSBLoop();
            syncIaButton();
            if (onShorts) {
                resolveShortsReadyFn()?.({ doc: document, win: window, videoId: vid });
            } else {
                resolveWatchReadyFn()?.({ doc: document, win: window, videoId: vid });
            }
            if (!onShorts && !isYtOptEnabled() && (S.settings.autoSubtitles || S.settings.transcriptDownload !== false)) {
                prefetchTorrentAudioIndex({ videoId: vid, player: getPlayer(), doc: document, win: window, requestFn: gmRequest });
            }
            (onShorts ? [1200] : [500, 1500, 3000]).forEach(delay => {
                const tid = setTimeout(() => {
                    if (S._tornDown || S.videoId !== vid) return;
                    apply1080pQuality(getPlayer(), S.qualityState, S.settings.auto1080p, { isShorts: onShorts });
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
        setupObservers();
        runAdPass();
        S._optCtrl.tick({ enabled: isYtOptEnabled(), pathname: location.pathname, force: true });
        S._dearrowCtrl.tick({
            enabled: S.settings.dearrowThumbnails !== false,
            shiftPeek: S.settings.dearrowShiftPeek !== false,
            simpleFallback: S.settings.dearrowSimpleFallback !== false
        });
        if (!onShorts && isAdBlockOn()) {
            dismissEnforcement(document, window, { player: getPlayer(), video: getVideo(), videoId: vid });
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
    clearTimeout(S._enforceTimer);
    S._enforceTimer = null;
    clearSubTimers();
    clearInterval(S._mainInterval);
    S._mainInterval = null;
    clearInterval(S._obsWaitInterval);
    S._obsWaitInterval = null;
    if (S._sbRafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(S._sbRafId);
    }
    S._sbRafId = null;
    try { S._adObserver?.disconnect?.(); } catch {}
    S._adObserver = null;
    S._observedPlayer = null;
    try { S._bodyObserver?.disconnect?.(); } catch {}
    S._bodyObserver = null;
    try { S._navObs?.disconnect?.(); } catch {}
    S._navObs = null;
    try { S._unsubSettings?.(); } catch {}
    S._unsubSettings = null;
    try { S._abortCtrl?.abort?.(); } catch {}
    try { S._aiCtrl?.destroy?.(); } catch {}
    try { S._tdCtrl?.destroy?.(); } catch {}
    try { S._optCtrl?.destroy?.(); } catch {}
    try { S._dearrowCtrl?.destroy?.(); } catch {}
    S._settled.stop();
    S._recovery.reset();
    S._longPause.reset();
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
    injectAdStyles(document, isAdBlockOn());
    if (isAdBlockOn()) {
        dismissEnforcement(document, window, { player: getPlayer(), video: getVideo(), videoId: S.videoId });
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
            if (isAdBlockOn()) runAdPass();
            resolveYouThereFn()?.(document, window, { player: getPlayer(), video: getVideo() });
            S._optCtrl.tick({ enabled: isYtOptEnabled(), pathname: location.pathname });
            if (runSlowTick) {
                S._dearrowCtrl.tick({
                    enabled: S.settings.dearrowThumbnails !== false,
                    shiftPeek: S.settings.dearrowShiftPeek !== false,
                    simpleFallback: S.settings.dearrowSimpleFallback !== false
                });
            }
            if (runSlowTick && isAdBlockOn()) {
                dismissEnforcement(document, window, { player: getPlayer(), video: getVideo(), videoId: S.videoId });
            }
            if (!onShortsTick && S.videoId) {
                const p = getPlayer();
                const v = getVideo();
                if (p && v && !p.classList?.contains?.('ad-showing') && !p.classList?.contains?.('ad-interrupting') && !hasOpenConfirmDialog(document)) {
                    const pos = Number(v.currentTime) || 0;
                    const dur = Number(v.duration) || 0;
                    const rate = Number(v.playbackRate) || 1;
                    const playing = !v.paused && !v.ended;
                    const buffering = (Number(v.readyState) || 0) < 3;
                    const decoded = (Number(v.readyState) || 0) >= 2;
                    S._resumePoint.observe(pos, rate);
                    if (isYtOptEnabled() && S._longPause.observe({ playing, videoId: S.videoId })) {
                        reloadPlayerAt(p, S.videoId, S._resumePoint.beforeFailure());
                    } else {
                        S._recovery.observeProgress({ position: pos, playing, buffering, decoded, rate });
                        if (isYtOptEnabled() && playing && buffering && S._recovery.isStalled() && S._recovery.tryAttempt(pos)) {
                            reloadPlayerAt(p, S.videoId, S._resumePoint.beforeFailure());
                        }
                    }
                    const bufferedEnd = getBufferedEndAt(v, pos);
                    if (
                        S._settled.observe({ position: pos, playing, buffering, decoded, bufferedEnd, duration: dur }) &&
                        isTabVisible() &&
                        S._settledPretranscribedVid !== S.videoId &&
                        (S.settings.autoSubtitles || S.settings.transcriptDownload !== false)
                    ) {
                        S._settledPretranscribedVid = S.videoId;
                        prefetchTorrentAudioIndex({ videoId: S.videoId, player: p, doc: document, win: window, requestFn: gmRequest });
                    }
                }
            }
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
        clearTimeout(S._enforceTimer);
        S._enforceTimer = null;
        clearSubTimers();
        clearInterval(S._mainInterval);
        S._mainInterval = null;
        clearInterval(S._obsWaitInterval);
        S._obsWaitInterval = null;
        if (S._sbRafId && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(S._sbRafId);
        }
        S._sbRafId = null;
        try { S._adObserver?.disconnect?.(); } catch {}
        S._adObserver = null;
        S._observedPlayer = null;
        try { S._bodyObserver?.disconnect?.(); } catch {}
        S._bodyObserver = null;
        try { S._navObs?.disconnect?.(); } catch {}
        S._navObs = null;
        const v = getVideo();
        if (v && S.adState.adSpeedActive) {
            v.playbackRate = 1;
            v.muted = false;
            v.volume = S.adState.prevVolume;
            S.adState.adSpeedActive = false;
            S.adState.wasAdShowing = false;
        }
        try { getAntiAdblockRotator(window).disable?.(); } catch {}
        syncAdStylesState(document, false);
        S._optCtrl.tick({ enabled: false });
        S._dearrowCtrl.tick({ enabled: false, shiftPeek: false, simpleFallback: false });
        S._settled.stop();
        S._recovery.reset();
        S._longPause.reset();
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
        syncAdStylesState(document, isAdBlockOn());
        if (isAdBlockOn()) {
            dismissEnforcement(document, window, { player: getPlayer(), video: getVideo(), videoId: S.videoId });
        }
        S._optCtrl.tick({ enabled: isYtOptEnabled(), pathname: location.pathname, force: true });
        S._dearrowCtrl.tick({
            enabled: S.settings.dearrowThumbnails !== false,
            shiftPeek: S.settings.dearrowShiftPeek !== false,
            simpleFallback: S.settings.dearrowSimpleFallback !== false
        });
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
            localStorage.setItem('supratube_ad_skip_enabled', isAdBlockOn(nextSettings) ? '1' : '0');
            localStorage.setItem('supratube_yt_optimizer_enabled', isYtOptEnabled(nextSettings) ? '1' : '0');
            localStorage.setItem('supratube_dearrow_enabled', nextSettings.dearrowThumbnails !== false ? '1' : '0');
        } catch {}
        if (!nextEnabled) {
            suspendRuntime();
            return;
        }
        if (!prevEnabled || S._suspended) {
            resumeRuntime();
            return;
        }
        S._optCtrl.tick({ enabled: isYtOptEnabled(nextSettings), pathname: location.pathname, force: true });
        S._dearrowCtrl.tick({
            enabled: nextSettings.dearrowThumbnails !== false,
            shiftPeek: nextSettings.dearrowShiftPeek !== false,
            simpleFallback: nextSettings.dearrowSimpleFallback !== false
        });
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
                if (!restartedAi && !isFallbackCaptionsActive(window, activeVid) && !isShortsUrl(location.pathname) && !isYtOptEnabled(nextSettings)) {
                    stopBackgroundAiPretranscribe(window);
                    const activeP = getPlayer();
                    if (activeP && isTabVisible()) {
                        startBackgroundAiPretranscribe({
                            player: activeP,
                            videoId: activeVid,
                            userLang: getEffectiveUserLang(),
                            asrEngine: nextSettings.asrEngine || 'auto',
                            aiAudioLang: nextSettings.aiAudioLang || 'auto',
                            aiTranslate: nextSettings?.aiTranslate !== false,
                            aiTranslateLang: nextSettings?.aiTranslateLang || 'auto',
                            doc: document,
                            win: window,
                            requestFn: gmRequest
                        });
                    }
                }
            }
        }
        syncAdStylesState(document, isAdBlockOn(nextSettings));
        if (!isAdBlockOn(nextSettings)) {
            const v = getVideo();
            if (v && S.adState.adSpeedActive) {
                v.playbackRate = 1;
                v.muted = false;
                v.volume = S.adState.prevVolume;
                S.adState.adSpeedActive = false;
                S.adState.wasAdShowing = false;
            }
            getAntiAdblockRotator(window).disable?.();
        } else {
            dismissEnforcement(document, window, { player: getPlayer(), video: getVideo(), videoId: activeVid });
        }
        refreshProgressBar();
        if (S.videoId) {
            apply1080pQuality(getPlayer(), S.qualityState, S.settings.auto1080p, { isShorts: isShortsUrl(location.pathname) });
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
})();
