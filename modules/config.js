export const CFG = Object.freeze({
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

export const ORDEN_MODULOS = Object.freeze([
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

export const DEFAULT_SETTINGS = Object.freeze({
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
export const UPDATE_NOTES = Object.freeze([
    'Corrige el salto automático cada 3 segundos en listas de reproducción',
    'Evita que las consultas internas reinicien el reproductor al cambiar de pista'
]);

export const ASR_BENCH_SCORES = Object.freeze({
    turbo: Object.freeze({ nota: '6,16/10', es: 79.3, en: 81.3, ru: 75.3, zh: 40.0, ja: 19.9 }),
    'large-v3': Object.freeze({ nota: '5,91/10', es: 76.2, en: 81.6, ru: 72.4, zh: 42.3, ja: 21.4 }),
    medium: Object.freeze({ nota: '5,91/10', es: 76.4, en: 76.4, ru: 67.3, zh: 42.2, ja: 21.5 }),
    'large-v2': Object.freeze({ nota: '5,78/10', es: 75.3, en: 75.7, ru: 70.5, zh: 42.1, ja: 20.9 }),
    small: Object.freeze({ nota: '5,68/10', es: 69.0, en: 74.4, ru: 64.8, zh: 37.8, ja: 20.5 }),
    base: Object.freeze({ nota: '4,92/10', es: 56.1, en: 66.8, ru: 49.7, zh: 32.9, ja: 17.8 }),
    tiny: Object.freeze({ nota: '4,29/10', es: 48.9, en: 60.5, ru: 36.4, zh: 29.7, ja: 11.9 }),
    parakeet: Object.freeze({ nota: '3,86/10', es: 77.5, en: 71.1, ru: 20.5, zh: 0.0, ja: 0.0 })
});

export function pickBestAsrEngineForLang(nativeLang) {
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

export const GEO_COOKIE_NAME = 'supratube_geo_lang';
export const CC_AUTO_STORAGE_KEY = 'supratube_cc_auto';

export const SPONSOR_CATEGORIES = Object.freeze([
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

export const SPONSOR_ACTION_TYPES = Object.freeze(['skip', 'mute']);

export const SPONSOR_COLORS = Object.freeze({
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

export const SKIP_SELECTORS = Object.freeze([
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    'button[class*="skip-ad"]',
    '[id*="skip-button"] button'
]);

export const ENFORCEMENT_SELS = Object.freeze([
    'ytd-enforcement-message-view-model',
    '.ytd-enforcement-message-view-model',
    'yt-playability-error-supported-renderers',
    '[id="enforcement-message"]',
    'yt-player-error-message-renderer'
]);

export const ENFORCEMENT_OBJ_KEYS = Object.freeze([
    'enforcementMessageViewModel',
    'bkaEnforcementMessageViewModel',
    'adBlockMessageViewModel',
    'enforcementMessage',
    'adBlockerOverlay',
    'adBlockDetected'
]);

export const AD_PRUNE_KEYS = Object.freeze([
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

export const AD_RENDERER_KEYS = Object.freeze([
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

export const COUNTRY_TO_LANG = Object.freeze({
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
