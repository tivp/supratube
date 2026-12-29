import { CFG, SPONSOR_CATEGORIES, SPONSOR_ACTION_TYPES, SPONSOR_COLORS } from './config.js';
import { gmRequest, getVideoId } from './utils.js';

const SPONSOR_CATEGORY_SET = new Set(SPONSOR_CATEGORIES);
const DEARROWS_MAX_CACHE = 2000;
const DEARROWS_MAX_CONCURRENT = 8;
const DEARROW_THUMB_IMG_SELECTOR = 'ytd-thumbnail img, yt-thumbnail-view-model img, yt-lockup-view-model img, ytd-playlist-thumbnail img, yt-collection-thumbnail-view-model img, a#thumbnail img, a.yt-lockup-view-model__content-image img';
const DEARROW_CARD_SELECTOR = 'yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-reel-item-renderer, ytd-playlist-renderer, ytd-radio-renderer, ytd-playlist-panel-video-renderer, ytd-playlist-video-renderer';
const DEARROW_THUMB_WRAPPER_SELECTOR = 'ytd-thumbnail, yt-thumbnail-view-model, ytd-playlist-thumbnail, yt-collection-thumbnail-view-model, a#thumbnail, a.yt-lockup-view-model__content-image';
const DEARROW_CSS_ID = 'supratube-dearrow-css';
let _dearrowCssInjected = false;

export function syncDearrowShieldState(doc = typeof document !== 'undefined' ? document : null, enabled = true) {
    try {
        const ds = doc?.documentElement?.dataset;
        if (!ds) return;
        if (enabled !== false) ds.supratubeDearrow = '1';
        else delete ds.supratubeDearrow;
    } catch {}
}

export const SIMPLE_THUMB_PALETTE = Object.freeze([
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

export function pickContrastingTextColor(hexColor) {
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

export function pickSimpleThumbColors(videoId) {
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

export function extractDescriptiveWord(rawTitle) {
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

export function injectDearrowStyles(doc = typeof document !== 'undefined' ? document : null) {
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

export function parseSponsorSegments(rawText, videoId) {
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

export function computeSegmentLayout(seg, duration) {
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

export function findSegmentToActOn(segments, currentTime, state) {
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

export async function sha256Prefix(str) {
    try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str)));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 4);
    } catch {
        return null;
    }
}

export async function fetchSponsorSegments(videoId, cacheMap = new Map()) {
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

export function injectSponsorBarStyles(doc = typeof document !== 'undefined' ? document : null) {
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

export function renderGreenProgressBar(segments, duration, doc = typeof document !== 'undefined' ? document : null, enabled = true) {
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

export function tickSponsorBlock({ video, segments, state, enabled }) {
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

export function parseDearrowBranding(rawText, videoId) {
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

export function buildDearrowThumbnailUrl(videoId, timestamp) {
    const vid = String(videoId || '').trim();
    if (!vid) return '';
    if (timestamp === null || timestamp === undefined || timestamp === '') {
        return `${CFG.dearrowThumbApi}?videoID=${encodeURIComponent(vid)}`;
    }
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || ts < 0) return '';
    return `${CFG.dearrowThumbApi}?videoID=${encodeURIComponent(vid)}&time=${encodeURIComponent(String(ts))}`;
}

export function extractVideoIdFromThumbnail(img) {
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

export function createDearrowController({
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
