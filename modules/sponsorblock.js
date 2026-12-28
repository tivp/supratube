import { CFG, SPONSOR_CATEGORIES, SPONSOR_ACTION_TYPES, SPONSOR_COLORS } from './config.js';
import { gmRequest, getVideoId } from './utils.js';

const SPONSOR_CATEGORY_SET = new Set(SPONSOR_CATEGORIES);
const DEARROWS_MAX_CACHE = 2000;
const DEARROWS_MAX_CONCURRENT = 4;
const DEARROW_THUMB_IMG_SELECTOR = 'ytd-thumbnail img, yt-thumbnail-view-model img, yt-lockup-view-model img, ytd-playlist-thumbnail img, yt-collection-thumbnail-view-model img, a#thumbnail img, a.yt-lockup-view-model__content-image img';
const DEARROW_CARD_SELECTOR = 'yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer';
const DEARROW_CSS_ID = 'supratube-dearrow-css';
let _dearrowCssInjected = false;

export function injectDearrowStyles(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || typeof doc.createElement !== 'function') return false;
    if (_dearrowCssInjected && doc.getElementById?.(DEARROW_CSS_ID)) return false;
    if (doc.getElementById?.(DEARROW_CSS_ID)) {
        _dearrowCssInjected = true;
        return false;
    }
    const target = doc.head || doc.documentElement;
    if (!target) return false;
    const css = `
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
        html[data-supratube-dearrow-peek="1"] img.supratube-dearrow-overlay {
            opacity: 0 !important;
            visibility: hidden !important;
        }
    `;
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

function isLeftShiftKey(ev) {
    if (!ev) return false;
    if (ev.code === 'ShiftLeft') return true;
    if (ev.key === 'Shift' && ev.location === 1) return true;
    return false;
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
    const queue = [];
    const boundErrorEls = typeof WeakSet === 'function' ? new WeakSet() : null;
    let running = 0;
    let activeEnabled = false;
    let shiftPeekEnabled = true;
    let peeking = false;
    let listenersBound = false;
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
                if (!img || img.dataset?.stDearrowMode === 'overlay') continue;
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
        if (!isLeftShiftKey(ev)) return;
        const target = (ev?.target === doc || ev?.target === win) ? doc?.activeElement : ev?.target;
        if (isEditableEventTarget(target)) return;
        setPeekMode(true);
    };

    const onKeyUp = ev => {
        if (!peeking) return;
        if (ev?.code === 'ShiftLeft' || ev?.key === 'Shift' || ev?.shiftKey === false) {
            setPeekMode(false);
        }
    };

    const onResetPeek = () => {
        if (peeking) setPeekMode(false);
    };

    const onVisChange = () => {
        if (peeking && doc?.hidden) setPeekMode(false);
    };

    const bindListeners = () => {
        if (listenersBound) return;
        listenersBound = true;
        try { win?.addEventListener?.('keydown', onKeyDown, true); } catch {}
        try { win?.addEventListener?.('keyup', onKeyUp, true); } catch {}
        if (doc && doc !== win) {
            try { doc.addEventListener?.('keydown', onKeyDown, true); } catch {}
            try { doc.addEventListener?.('keyup', onKeyUp, true); } catch {}
        }
        try { win?.addEventListener?.('blur', onResetPeek, { passive: true }); } catch {}
        try { doc?.addEventListener?.('visibilitychange', onVisChange, { passive: true }); } catch {}
    };

    const unbindListeners = () => {
        if (!listenersBound) return;
        listenersBound = false;
        try { win?.removeEventListener?.('keydown', onKeyDown, true); } catch {}
        try { win?.removeEventListener?.('keyup', onKeyUp, true); } catch {}
        if (doc && doc !== win) {
            try { doc.removeEventListener?.('keydown', onKeyDown, true); } catch {}
            try { doc.removeEventListener?.('keyup', onKeyUp, true); } catch {}
        }
        try { win?.removeEventListener?.('blur', onResetPeek); } catch {}
        try { doc?.removeEventListener?.('visibilitychange', onVisChange); } catch {}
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

    const scheduleRescan = () => {
        if (destroyed || !activeEnabled || rescanTimer) return;
        const setT = typeof win?.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
        rescanTimer = setT(() => {
            rescanTimer = null;
            if (!destroyed && activeEnabled) scan();
        }, 150);
        if (typeof rescanTimer?.unref === 'function') rescanTimer.unref();
    };

    const applyToImg = (img, vid, branding) => {
        if (!img || !branding || branding.keepOriginal === true) return;
        const targetUrl = buildDearrowThumbnailUrl(vid, branding.thumbnailTime);
        if (!targetUrl) return;
        if (img.dataset?.stDearrowFailed === '1' && img.dataset?.stDearrowVid === vid) return;
        const currentSrc = String(img.getAttribute?.('src') || img.src || '');
        if (!currentSrc) return;

        const host = img.parentElement;
        if (host && typeof doc?.createElement === 'function' && typeof host.appendChild === 'function') {
            injectDearrowStyles(doc);
            let hostPos = '';
            try {
                if (typeof win?.getComputedStyle === 'function') {
                    hostPos = String(win.getComputedStyle(host)?.position || '').toLowerCase();
                }
            } catch {}
            if (!hostPos || hostPos === 'static') {
                try { host.classList?.add?.('supratube-dearrow-host'); } catch {}
            }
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
                    setCacheEntry(vid, {
                        title: branding.title ?? null,
                        thumbnailTime: null,
                        keepOriginal: true
                    });
                }, { passive: true });
            }
            overlay.src = targetUrl;
            if (overlay.complete && Number(overlay.naturalWidth) > 0 && overlay.dataset) {
                overlay.dataset.stDearrowReady = '1';
            }
            host.appendChild(overlay);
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

    const fetchBranding = async vid => {
        const prefix = await sha256Prefix(vid);
        if (!prefix || destroyed) {
            pending.delete(vid);
            return;
        }
        let found = { title: null, thumbnailTime: null, keepOriginal: false };
        let gotUseful = false;
        try {
            const url = `${CFG.dearrowBrandingApi}/${prefix}`;
            const res = await requestFn(url, { anonymous: true, timeout: 8000 });
            if (res?.status === 200 && res.text) {
                let parsed = null;
                try { parsed = JSON.parse(res.text); } catch {}
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    const keys = Object.keys(parsed);
                    for (let i = 0; i < keys.length; i++) {
                        const k = keys[i];
                        const entryBranding = parseDearrowEntry(parsed[k]);
                        setCacheEntry(k, entryBranding);
                        if (k === vid) found = entryBranding;
                    }
                    if (!cache.has(vid)) {
                        setCacheEntry(vid, found);
                    }
                } else {
                    setCacheEntry(vid, found);
                }
                gotUseful = !found.keepOriginal;
            } else if (res?.status === 404) {
                setCacheEntry(vid, found);
                gotUseful = true;
            }
        } catch {
            // Keep YouTube thumbnail on transient network failure.
        } finally {
            pending.delete(vid);
            if (gotUseful) scheduleRescan();
        }
    };

    const pump = () => {
        while (!destroyed && activeEnabled && running < DEARROWS_MAX_CONCURRENT && queue.length > 0) {
            const vid = queue.pop();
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
        const overlays = doc.querySelectorAll('img.supratube-dearrow-overlay') || [];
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
            if (img.dataset?.stDearrowMode !== 'overlay') {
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
            }
            restored++;
        }
        return restored;
    };

    const scan = () => {
        if (destroyed || !activeEnabled || !doc?.querySelectorAll) return;
        const imgs = doc.querySelectorAll(DEARROW_THUMB_IMG_SELECTOR) || [];
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            if (!img) continue;
            const vid = extractVideoIdFromThumbnail(img);
            if (!vid) continue;
            const prevVid = img.dataset?.stDearrowVid || '';
            if (prevVid && prevVid !== vid && img.dataset) {
                const oldOverlay = img.parentElement?.querySelector?.('img.supratube-dearrow-overlay');
                if (oldOverlay) {
                    try { oldOverlay.remove?.(); } catch {}
                }
                delete img.dataset.stDearrowApplied;
                delete img.dataset.stDearrowMode;
                delete img.dataset.stDearrowPeeking;
                delete img.dataset.stDearrowUrl;
                delete img.dataset.stDearrowFailed;
                delete img.dataset.stDearrowOrigSrc;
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
            if (!pending.has(vid)) {
                pending.add(vid);
                queue.push(vid);
            }
        }
        pump();
    };

    return {
        tick({ enabled = false, shiftPeek = true } = {}) {
            if (destroyed) return false;
            const nextOn = Boolean(enabled);
            shiftPeekEnabled = Boolean(shiftPeek);
            if (!nextOn) {
                activeEnabled = false;
                setPeekMode(false);
                queue.length = 0;
                clearRescanTimer();
                restoreAll();
                return false;
            }
            bindListeners();
            activeEnabled = true;
            if (!shiftPeekEnabled && peeking) {
                setPeekMode(false);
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
            unbindListeners();
            queue.length = 0;
            pending.clear();
            clearRescanTimer();
            restoreAll();
        }
    };
}
