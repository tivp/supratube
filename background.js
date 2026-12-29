// Service Worker: proxy HTTP sin CORS (SponsorBlock e IP geo) y compilador/actualizador desde GitHub.

const REPO_API_COMMIT = 'https://api.github.com/repos/tivp/supratube/commits/main';
const REPO_RAW_BASE = 'https://raw.githubusercontent.com/tivp/supratube/main';
const CACHE_KEY = 'supratube_github_cache';
const SETTINGS_KEY = 'supratube_settings';
const SYNC_CHECK_KEY = 'supratube_last_sync_check';
const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
const USER_SCRIPT_ID = 'supratube-github-bundle';
const MATCHES_YOUTUBE = ['https://www.youtube.com/*', 'https://m.youtube.com/*'];
const EXT_VERSION = chrome.runtime?.getManifest?.()?.version || '1.0.80';
const ICON_PATHS_ON = Object.freeze({
    16: '/icons/icon-16.png',
    48: '/icons/icon-48.png',
    128: '/icons/icon-128.png'
});
const ICON_PATHS_OFF = Object.freeze({
    16: '/icons/icon-16-off.png',
    48: '/icons/icon-48-off.png',
    128: '/icons/icon-128-off.png'
});
const iconImageDataCache = new Map();
const SHINE_ALARM_NAME = 'supratube_ruby_shine';
const SHINE_FRAME_COUNT = 10;
const SHINE_FRAME_MS = 55;
const SHINE_PAUSE_MS = 5500;
const SHINE_ANGLE_RAD = (-28 * Math.PI) / 180;
let shineFramesCache = null;
let shineStepTimer = null;
let shinePauseTimer = null;
let shineActive = false;
let masterEnabledCache = true;

const ORDEN_MODULOS = [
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
];

const DEFAULT_SETTINGS_SYNC = {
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

const controladoresActivos = new Map();
let autoSyncEnCurso = null;

function tieneSoporteUserScripts() {
    return typeof chrome.userScripts !== 'undefined' && typeof chrome.userScripts.register === 'function';
}

function parseVersionDesdeConfig(codigoConfig) {
    const match = String(codigoConfig || '').match(/version\s*:\s*['"](\d+\.\d+\.\d+)['"]/);
    return match ? match[1] : '';
}

function compararSemver(a, b) {
    const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
        const diff = (pa[i] || 0) - (pb[i] || 0);
        if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
}

function parseOrdenModulosDesdeConfig(codigoConfig) {
    const match = String(codigoConfig || '').match(/ORDEN_MODULOS\s*=\s*(?:Object\.freeze\s*\(\s*)?\[([\s\S]*?)\]/);
    if (!match) return ORDEN_MODULOS.slice();
    const encontrados = [];
    const itemRe = /['"]([a-zA-Z0-9_.-]+\.js)['"]/g;
    let m;
    while ((m = itemRe.exec(match[1])) !== null) {
        if (!encontrados.includes(m[1])) encontrados.push(m[1]);
    }
    if (encontrados.includes('config.js') && encontrados.includes('main.js') && encontrados.length >= 2) {
        return encontrados;
    }
    return ORDEN_MODULOS.slice();
}

/*
 * INSTRUCCIÓN PARA IA (MENSAJES DE ACTUALIZACIÓN):
 * Siempre mostrar al usuario viñetas en español simple neutro, sin hiperlalia ni tecnicismos,
 * y sin exceder 200 caracteres en total.
 */
function limitarNotas200(items) {
    const out = [];
    let usado = 0;
    for (const raw of items) {
        const clean = String(raw || '').replace(/^[-*•]\s+/, '').trim();
        if (!clean) continue;
        const costo = clean.length + (out.length ? 3 : 2);
        if (usado + costo <= 200) {
            out.push(clean);
            usado += costo;
        } else if (!out.length) {
            out.push(clean.slice(0, 195).trim());
            break;
        } else {
            break;
        }
    }
    return out;
}

function parseNotasDesdeConfig(codigoConfig) {
    const match = String(codigoConfig || '').match(/UPDATE_NOTES\s*=\s*(?:Object\.freeze\s*\(\s*)?\[([\s\S]*?)\]/);
    if (!match) return [];
    const encontrados = [];
    const strRe = /(['"])((?:\\.|(?!\1)[^\\])*)\1/g;
    let m;
    while ((m = strRe.exec(match[1])) !== null) {
        const val = m[2].replace(/\\(['"\\])/g, '$1').trim();
        if (val) encontrados.push(val);
    }
    return limitarNotas200(encontrados);
}

function extraerNotasActualizacion(codigoConfig, rawCommitMessage) {
    const deConfig = parseNotasDesdeConfig(codigoConfig);
    if (deConfig.length) return deConfig;
    const lineas = String(rawCommitMessage || '')
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
    const vinetas = lineas.filter(l => /^[-*•]\s+/.test(l));
    if (vinetas.length) return limitarNotas200(vinetas);
    return lineas.length ? limitarNotas200([lineas[0]]) : [];
}

function esCacheValido(cache) {
    if (!cache || typeof cache.codigoCompilado !== 'string' || !cache.codigoCompilado) {
        return false;
    }
    if (cache.extVersion !== EXT_VERSION) {
        return false;
    }
    const cacheModVersion = parseVersionDesdeConfig(cache.modulos?.['config.js']);
    if (cacheModVersion && compararSemver(cacheModVersion, EXT_VERSION) < 0) {
        return false;
    }
    if (!cache.modulos || typeof cache.modulos !== 'object') {
        return false;
    }
    return ORDEN_MODULOS.every(nombre => typeof cache.modulos[nombre] === 'string' && cache.modulos[nombre].length > 0);
}

// Empaqueta los módulos ESM en una sola IIFE para ejecutarla en el mundo MAIN.
function compilarBundleDesdeModulos(mapaModulos, listaOrden = ORDEN_MODULOS) {
    const bloques = listaOrden.map(nombre => {
        let codigo = String(mapaModulos[nombre] || '');
        codigo = codigo.replace(/^import\s+[\s\S]*?\bfrom\s+['"][^'"]+['"];?[ \t]*(?:\r?\n|$)/gm, '');
        codigo = codigo.replace(/^import\s+['"][^'"]+['"];?[ \t]*(?:\r?\n|$)/gm, '');
        codigo = codigo.replace(/^export\s+(async\s+function|function|const|let)/gm, '$1');
        return `// --- ${nombre} ---\n${codigo.trim()}`;
    });

    return `(() => {\n'use strict';\nif (window.__supratubeEjecutado && !window.__supratubeForceReinit) return;\nif (typeof window.__supratubeTeardown === 'function') {\n    try { window.__supratubeTeardown(); } catch {}\n}\nwindow.__supratubeForceReinit = false;\nwindow.__supratubeEjecutado = true;\n\n${bloques.join('\n\n')}\n})();\n`;
}

async function sincronizarUserScriptRegistrado(codigoCompilado) {
    if (!tieneSoporteUserScripts() || !codigoCompilado) {
        return false;
    }

    try {
        try {
            await chrome.userScripts.unregister({ ids: [USER_SCRIPT_ID] });
        } catch {
            // No había versión previa registrada.
        }

        try {
            await chrome.userScripts.register([
                {
                    id: USER_SCRIPT_ID,
                    matches: MATCHES_YOUTUBE,
                    allFrames: false,
                    js: [{ code: codigoCompilado }],
                    runAt: 'document_start',
                    world: 'MAIN'
                }
            ]);
            return true;
        } catch {
            if (typeof chrome.userScripts.configureWorld === 'function') {
                try {
                    await chrome.userScripts.configureWorld({ messaging: true });
                } catch {
                    // El puente DOM de content.js sigue disponible como respaldo.
                }
            }
            await chrome.userScripts.register([
                {
                    id: USER_SCRIPT_ID,
                    matches: MATCHES_YOUTUBE,
                    allFrames: false,
                    js: [{ code: codigoCompilado }],
                    runAt: 'document_start',
                    world: 'USER_SCRIPT'
                }
            ]);
            return true;
        }
    } catch {
        return false;
    }
}

async function asegurarUserScriptDesdeCache() {
    if (!tieneSoporteUserScripts()) return { activo: false, registradoAhora: false, cache: null };

    const datos = await chrome.storage.local.get(CACHE_KEY);
    const cache = datos[CACHE_KEY] || null;
    if (!esCacheValido(cache)) {
        try {
            await chrome.userScripts.unregister({ ids: [USER_SCRIPT_ID] });
        } catch {
            // No había versión previa registrada.
        }
        if (cache) {
            try {
                await chrome.storage.local.remove?.(CACHE_KEY);
            } catch {
                // Ignorar error de limpieza.
            }
        }
        return { activo: false, registradoAhora: false, cache: null };
    }

    try {
        const existentes = await chrome.userScripts.getScripts({ ids: [USER_SCRIPT_ID] });
        if (existentes && existentes.length > 0) {
            return { activo: true, registradoAhora: false, cache };
        }
    } catch {
        // Reintentar registro abajo.
    }

    const ok = await sincronizarUserScriptRegistrado(cache.codigoCompilado);
    return { activo: ok, registradoAhora: ok, cache };
}

async function inyectarScriptLocalEnMain(tabId, frameId, { forceReinit = false } = {}) {
    if (!tabId) return false;
    const frameIds = typeof frameId === 'number' ? [frameId] : undefined;
    const target = frameIds ? { tabId, frameIds } : { tabId };

    try {
        const [chk] = await chrome.scripting.executeScript({
            target,
            world: 'MAIN',
            func: force => {
                const prev = Boolean(window.__supratubeEjecutado);
                if (force) window.__supratubeForceReinit = true;
                return prev;
            },
            args: [Boolean(forceReinit)]
        });
        if (chk?.result && !forceReinit) {
            return true;
        }
        await chrome.scripting.executeScript({
            target,
            world: 'MAIN',
            files: ['script.js'],
            injectImmediately: true
        });
        return true;
    } catch {
        return false;
    }
}

async function asegurarPuenteEnPestana(tabId) {
    if (!tabId) return false;
    let bridgeAlive = false;
    try {
        if (typeof chrome.tabs?.sendMessage === 'function') {
            const pong = await chrome.tabs.sendMessage(tabId, { action: 'SUPRATUBE_PING' });
            bridgeAlive = Boolean(pong?.ok);
        }
    } catch {
        bridgeAlive = false;
    }
    if (bridgeAlive) return true;
    if (typeof chrome.scripting?.executeScript !== 'function') return false;
    try {
        await chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            files: ['page-hook.js'],
            injectImmediately: true
        });
    } catch {
        // Ignorar si la pestaña no admite inyección MAIN o ya tiene el hook.
    }
    try {
        await chrome.scripting.executeScript({
            target: { tabId },
            files: ['content.js'],
            injectImmediately: true
        });
        return true;
    } catch {
        return false;
    }
}

async function probeEstadoBundleEnPestana(tabId) {
    if (!tabId || typeof chrome.scripting?.executeScript !== 'function') {
        return { executed: false, hasTeardown: false };
    }
    try {
        const [res] = await chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            func: () => ({
                executed: Boolean(window.__supratubeEjecutado),
                hasTeardown: typeof window.__supratubeTeardown === 'function'
            })
        });
        return res?.result || { executed: false, hasTeardown: false };
    } catch {
        return { executed: false, hasTeardown: false };
    }
}

async function ejecutarCodigoEnPestana(tabId, codigoCompilado, { forceReinit = false } = {}) {
    if (!tabId || !codigoCompilado) return false;
    const payload = forceReinit
        ? `window.__supratubeForceReinit = true;\n${codigoCompilado}`
        : codigoCompilado;

    if (tieneSoporteUserScripts() && typeof chrome.userScripts.execute === 'function') {
        for (const world of ['MAIN', 'USER_SCRIPT']) {
            try {
                await chrome.userScripts.execute({
                    target: { tabId },
                    js: [{ code: payload }],
                    world
                });
                return true;
            } catch {
                // Probar siguiente mundo o respaldo local.
            }
        }
    }

    return inyectarScriptLocalEnMain(tabId, undefined, { forceReinit });
}

async function limpiarCacheYUserScriptRemoto() {
    try {
        if (tieneSoporteUserScripts()) {
            await chrome.userScripts.unregister({ ids: [USER_SCRIPT_ID] });
        }
    } catch {
        // No había versión previa registrada.
    }
    try {
        await chrome.storage.local.remove?.(CACHE_KEY);
    } catch {
        // Ignorar si no había caché previa.
    }
}

async function desplegarActualizacionEnPestanas({ codigoCompilado = '', usarLocal = false, recargarLegado = false } = {}) {
    let pestanasActualizadas = 0;
    try {
        const pestanas = await chrome.tabs.query({ url: MATCHES_YOUTUBE });
        for (const tab of pestanas) {
            if (!tab.id) continue;
            const estado = await probeEstadoBundleEnPestana(tab.id);
            if (recargarLegado && estado.executed && !estado.hasTeardown && typeof chrome.tabs?.reload === 'function') {
                try {
                    await chrome.tabs.reload(tab.id);
                    pestanasActualizadas++;
                    continue;
                } catch {
                    // Respaldo: continuar con reinyección directa.
                }
            }
            await asegurarPuenteEnPestana(tab.id);
            const ejecutado = usarLocal
                ? await inyectarScriptLocalEnMain(tab.id, undefined, { forceReinit: true })
                : await ejecutarCodigoEnPestana(tab.id, codigoCompilado, { forceReinit: true });
            if (ejecutado) pestanasActualizadas++;
        }
    } catch {
        // Ignorar si no hay pestañas de YouTube abiertas.
    }
    return pestanasActualizadas;
}

async function actualizarScriptsDesdeGithub({ recargarLegado = false } = {}) {
    let sha = '';
    let shaCorto = 'main';
    let rawCommitMessage = '';
    let mensajeCommit = 'Actualización desde GitHub';
    let fechaCommit = '';

    try {
        const resCommit = await fetch(`${REPO_API_COMMIT}?t=${Date.now()}`, {
            cache: 'no-store',
            headers: { Accept: 'application/vnd.github+json' }
        });
        if (resCommit?.ok) {
            const commitData = await resCommit.json();
            sha = String(commitData?.sha || '');
            if (sha) shaCorto = sha.slice(0, 7);
            rawCommitMessage = String(commitData?.commit?.message || '').trim();
            if (rawCommitMessage) mensajeCommit = rawCommitMessage.split('\n')[0].trim();
            fechaCommit = commitData?.commit?.author?.date || '';
        }
    } catch {
        // Respaldo automático a raw.githubusercontent.com si api.github.com devuelve 403/límite o falla.
    }

    const rawBase = sha ? `${REPO_RAW_BASE.replace(/\/main$/, '')}/${encodeURIComponent(sha)}` : REPO_RAW_BASE;
    const nonce = Date.now();
    const resConfig = await fetch(`${rawBase}/modules/config.js?t=${nonce}`, { cache: 'no-store' });
    if (!resConfig.ok) {
        throw new Error(`Error al bajar modules/config.js (HTTP ${resConfig.status})`);
    }
    const configTexto = await resConfig.text();
    const remoteVersion = parseVersionDesdeConfig(configTexto);
    if (!sha && remoteVersion) {
        shaCorto = `v${remoteVersion}`;
        mensajeCommit = `Versión v${remoteVersion}`;
    }
    const listaModulos = parseOrdenModulosDesdeConfig(configTexto);

    if (remoteVersion && compararSemver(remoteVersion, EXT_VERSION) < 0) {
        await limpiarCacheYUserScriptRemoto();
        await chrome.storage.local.set({ [SYNC_CHECK_KEY]: Date.now() });
        const pestanasActualizadas = await desplegarActualizacionEnPestanas({
            usarLocal: true,
            recargarLegado
        });
        return {
            ok: true,
            swVersion: EXT_VERSION,
            localVigente: true,
            cache: {
                sha,
                shaCorto,
                mensajeCommit: `Versión local v${EXT_VERSION} vigente (GitHub aún en v${remoteVersion})`,
                notasActualizacion: parseNotasDesdeConfig(configTexto),
                fechaCommit,
                actualizadoEn: new Date().toLocaleString('es-CL'),
                totalModulos: ORDEN_MODULOS.length
            },
            userScriptsActivo: tieneSoporteUserScripts(),
            pestanasActualizadas
        };
    }

    const restantes = await Promise.all(
        listaModulos
            .filter(nombre => nombre !== 'config.js')
            .map(async nombre => {
                const url = `${rawBase}/modules/${nombre}?t=${nonce}`;
                const resp = await fetch(url, { cache: 'no-store' });
                if (!resp.ok) {
                    throw new Error(`Error al bajar modules/${nombre} (HTTP ${resp.status})`);
                }
                const texto = await resp.text();
                return [nombre, texto];
            })
    );

    const modulos = { 'config.js': configTexto, ...Object.fromEntries(restantes) };
    const codigoCompilado = compilarBundleDesdeModulos(modulos, listaModulos);
    const notasActualizacion = extraerNotasActualizacion(configTexto, rawCommitMessage);

    const cache = {
        extVersion: EXT_VERSION,
        sha,
        shaCorto,
        mensajeCommit,
        notasActualizacion,
        fechaCommit,
        actualizadoEn: new Date().toLocaleString('es-CL'),
        modulos,
        codigoCompilado
    };

    await chrome.storage.local.set({ [CACHE_KEY]: cache, [SYNC_CHECK_KEY]: Date.now() });

    const userScriptsActivo = await sincronizarUserScriptRegistrado(codigoCompilado);
    const pestanasActualizadas = await desplegarActualizacionEnPestanas({
        codigoCompilado,
        usarLocal: !userScriptsActivo,
        recargarLegado
    });

    return {
        ok: true,
        swVersion: EXT_VERSION,
        cache: {
            sha: cache.sha,
            shaCorto: cache.shaCorto,
            mensajeCommit: cache.mensajeCommit,
            notasActualizacion: cache.notasActualizacion,
            fechaCommit: cache.fechaCommit,
            actualizadoEn: cache.actualizadoEn,
            totalModulos: listaModulos.length
        },
        userScriptsActivo,
        pestanasActualizadas
    };
}

async function verificarActualizacionAutomaticaEnFondo({ forzar = false } = {}) {
    if (!tieneSoporteUserScripts()) return false;
    if (autoSyncEnCurso) return autoSyncEnCurso;

    autoSyncEnCurso = (async () => {
        try {
            const datos = await chrome.storage.local.get([SYNC_CHECK_KEY, CACHE_KEY]);
            const ultimoChequeo = Number(datos?.[SYNC_CHECK_KEY] || 0);
            if (!forzar && ultimoChequeo && Date.now() - ultimoChequeo < AUTO_SYNC_INTERVAL_MS) {
                return false;
            }
            await chrome.storage.local.set({ [SYNC_CHECK_KEY]: Date.now() });

            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 4000);
            let resCommit;
            try {
                resCommit = await fetch(`${REPO_API_COMMIT}?t=${Date.now()}`, {
                    cache: 'no-store',
                    headers: { Accept: 'application/vnd.github+json' },
                    signal: ctrl.signal
                });
            } finally {
                clearTimeout(timer);
            }
            if (!resCommit?.ok) return false;
            const commitData = await resCommit.json();
            const remoteSha = String(commitData?.sha || '');
            const cache = datos?.[CACHE_KEY];
            if (!remoteSha || (esCacheValido(cache) && cache.sha === remoteSha)) {
                return false;
            }
            await actualizarScriptsDesdeGithub();
            return true;
        } catch {
            return false;
        } finally {
            autoSyncEnCurso = null;
        }
    })();

    return autoSyncEnCurso;
}

async function leerSupraTubeHabilitado() {
    try {
        const datos = await chrome.storage.local.get(SETTINGS_KEY);
        const s = datos?.[SETTINGS_KEY];
        if (s && typeof s === 'object' && 'enabled' in s) {
            return s.enabled !== false;
        }
    } catch {}
    return true;
}

async function construirImageDataIcono(isOn) {
    if (
        typeof OffscreenCanvas !== 'function' ||
        typeof createImageBitmap !== 'function' ||
        typeof chrome.runtime?.getURL !== 'function' ||
        typeof fetch !== 'function'
    ) {
        return null;
    }
    const key = isOn ? 'on' : 'off';
    if (iconImageDataCache.has(key)) return iconImageDataCache.get(key);

    let bitmap = null;
    let desaturar = false;
    try {
        const res = await fetch(chrome.runtime.getURL(isOn ? 'icons/icon-128.png' : 'icons/icon-128-off.png'));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        bitmap = await createImageBitmap(await res.blob());
    } catch {
        if (isOn) return null;
        try {
            const res = await fetch(chrome.runtime.getURL('icons/icon-128.png'));
            if (!res.ok) return null;
            bitmap = await createImageBitmap(await res.blob());
            desaturar = true;
        } catch {
            return null;
        }
    }

    try {
        const imageData = {};
        for (const size of [16, 32, 48]) {
            const canvas = new OffscreenCanvas(size, size);
            const ctx = canvas.getContext('2d', { willReadFrequently: desaturar });
            if (!ctx) return null;
            ctx.drawImage(bitmap, 0, 0, size, size);
            const frame = ctx.getImageData(0, 0, size, size);
            if (desaturar) {
                const d = frame.data;
                for (let i = 0; i < d.length; i += 4) {
                    const l = Math.min(255, Math.round((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * 1.18));
                    d[i] = l;
                    d[i + 1] = l;
                    d[i + 2] = l;
                }
            }
            imageData[size] = frame;
        }
        iconImageDataCache.set(key, imageData);
        return imageData;
    } finally {
        try { bitmap?.close?.(); } catch {}
    }
}

function dibujarFrameBrilloRubi(bitmap, size, progress) {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(bitmap, 0, 0, size, size);

    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const cx = (-0.45 + progress * 1.9) * size;
    ctx.translate(cx, size / 2);
    ctx.rotate(SHINE_ANGLE_RAD);

    const bandW = Math.max(4, size * 0.28);
    const grad = ctx.createLinearGradient(-bandW / 2, 0, bandW / 2, 0);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.35)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.35)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-bandW / 2, -size, bandW, size * 2);

    const trailW = Math.max(1.5, size * 0.08);
    const trailOffset = -bandW * 0.85;
    const trailGrad = ctx.createLinearGradient(trailOffset - trailW / 2, 0, trailOffset + trailW / 2, 0);
    trailGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    trailGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.45)');
    trailGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = trailGrad;
    ctx.fillRect(trailOffset - trailW / 2, -size, trailW, size * 2);

    ctx.restore();
    return ctx.getImageData(0, 0, size, size);
}

async function construirFramesBrilloRubi() {
    if (shineFramesCache) return shineFramesCache;
    if (
        typeof OffscreenCanvas !== 'function' ||
        typeof createImageBitmap !== 'function' ||
        typeof chrome.runtime?.getURL !== 'function' ||
        typeof fetch !== 'function'
    ) {
        return null;
    }

    let bitmap = null;
    try {
        const res = await fetch(chrome.runtime.getURL('icons/icon-128.png'));
        if (!res.ok) return null;
        bitmap = await createImageBitmap(await res.blob());
        const frames = [];
        for (let i = 0; i < SHINE_FRAME_COUNT; i++) {
            const progress = SHINE_FRAME_COUNT > 1 ? i / (SHINE_FRAME_COUNT - 1) : 0.5;
            const imageData = {};
            for (const size of [16, 32, 48]) {
                const frame = dibujarFrameBrilloRubi(bitmap, size, progress);
                if (!frame) return null;
                imageData[size] = frame;
            }
            frames.push(imageData);
        }
        shineFramesCache = frames;
        return frames;
    } catch {
        return null;
    } finally {
        try { bitmap?.close?.(); } catch {}
    }
}

function detenerBrilloRubi({ limpiarAlarma = false } = {}) {
    if (shineStepTimer) {
        clearTimeout(shineStepTimer);
        shineStepTimer = null;
    }
    if (shinePauseTimer) {
        clearTimeout(shinePauseTimer);
        shinePauseTimer = null;
    }
    shineActive = false;
    if (limpiarAlarma) {
        try { chrome.alarms?.clear?.(SHINE_ALARM_NAME)?.catch?.(() => {}); } catch {}
    }
}

async function ejecutarPasadaBrilloRubi({ repetir = true } = {}) {
    if (!masterEnabledCache || !chrome.action?.setIcon) {
        detenerBrilloRubi();
        return false;
    }
    const frames = await construirFramesBrilloRubi();
    if (!frames?.length || !masterEnabledCache) {
        detenerBrilloRubi();
        return false;
    }
    detenerBrilloRubi();
    shineActive = true;
    let idx = 0;

    const step = () => {
        if (!masterEnabledCache) {
            detenerBrilloRubi();
            return;
        }
        if (idx < frames.length) {
            try {
                const res = chrome.action.setIcon({ imageData: frames[idx] });
                if (res && typeof res.catch === 'function') res.catch(() => {});
            } catch {}
            idx++;
            shineStepTimer = setTimeout(step, SHINE_FRAME_MS);
            return;
        }
        shineStepTimer = null;
        shineActive = false;
        construirImageDataIcono(true)
            .then(base => {
                if (!masterEnabledCache || !base) return;
                const res = chrome.action.setIcon({ imageData: base });
                if (res && typeof res.catch === 'function') res.catch(() => {});
            })
            .catch(() => {});
        if (repetir && masterEnabledCache) {
            shinePauseTimer = setTimeout(() => {
                shinePauseTimer = null;
                ejecutarPasadaBrilloRubi({ repetir: true }).catch(() => {});
            }, SHINE_PAUSE_MS);
        }
    };

    step();
    return true;
}

function sincronizarBrilloRubi(enabled, { inmediato = false } = {}) {
    masterEnabledCache = enabled !== false;
    if (!masterEnabledCache) {
        detenerBrilloRubi({ limpiarAlarma: true });
        return;
    }
    try { chrome.alarms?.create?.(SHINE_ALARM_NAME, { periodInMinutes: 0.5 }); } catch {}
    if (inmediato || (!shineActive && !shinePauseTimer)) {
        ejecutarPasadaBrilloRubi({ repetir: true }).catch(() => {});
    }
}

async function actualizarIconoExtension(enabled) {
    const isOn = enabled !== false;
    masterEnabledCache = isOn;
    if (!isOn) {
        detenerBrilloRubi({ limpiarAlarma: true });
    }
    try {
        await chrome.action?.setTitle?.({ title: isOn ? 'SupraTube' : 'SupraTube (Apagado)' });
    } catch {}
    if (!chrome.action?.setIcon) return;
    try {
        const imageData = await construirImageDataIcono(isOn);
        if (imageData) {
            await chrome.action.setIcon({ imageData });
            return;
        }
    } catch {}
    try {
        await chrome.action.setIcon({ path: isOn ? ICON_PATHS_ON : ICON_PATHS_OFF });
    } catch {}
}

async function aplicarEstadoMaestroExtension(enabled) {
    const isOn = enabled !== false;
    await actualizarIconoExtension(isOn);
    if (!isOn) {
        if (activeWhisperTabId !== null || activeWhisperVideoId) {
            const vid = activeWhisperVideoId;
            activeWhisperTabId = null;
            activeWhisperVideoId = '';
            activeWhisperManualForce = false;
            clearActiveWhisperSession();
            try { chrome.runtime.sendMessage({ target: 'offscreen', type: 'STOP', videoId: vid }).catch(() => {}); } catch {}
        }
        try {
            if (tieneSoporteUserScripts()) {
                await chrome.userScripts.unregister({ ids: [USER_SCRIPT_ID] });
            }
        } catch {}
        return { ok: true, enabled: false };
    }

    sincronizarBrilloRubi(true, { inmediato: true });
    const info = await asegurarUserScriptDesdeCache();
    try {
        const pestanas = await chrome.tabs?.query?.({ url: MATCHES_YOUTUBE }) || [];
        for (const tab of pestanas) {
            if (!tab.id) continue;
            const estado = await probeEstadoBundleEnPestana(tab.id);
            if (!estado.executed) {
                await asegurarPuenteEnPestana(tab.id);
                if (info.activo && info.cache?.codigoCompilado) {
                    await ejecutarCodigoEnPestana(tab.id, info.cache.codigoCompilado);
                } else {
                    await inyectarScriptLocalEnMain(tab.id);
                }
            }
        }
    } catch {}
    return { ok: true, enabled: true };
}

leerSupraTubeHabilitado()
    .then(async isOn => {
        await actualizarIconoExtension(isOn);
        if (isOn) {
            sincronizarBrilloRubi(true, { inmediato: true });
            return asegurarUserScriptDesdeCache();
        }
        try {
            if (tieneSoporteUserScripts()) await chrome.userScripts.unregister({ ids: [USER_SCRIPT_ID] });
        } catch {}
    })
    .catch(() => {});

chrome.storage?.onChanged?.addListener?.((cambios, area) => {
    if (area === 'local' && cambios?.[SETTINGS_KEY]) {
        const nextVal = cambios[SETTINGS_KEY].newValue;
        const isOn = nextVal?.enabled !== false;
        actualizarIconoExtension(isOn)
            .then(() => {
                if (isOn) sincronizarBrilloRubi(true, { inmediato: false });
            })
            .catch(() => {});
    }
});

chrome.alarms?.onAlarm?.addListener?.(alarm => {
    if (alarm?.name !== SHINE_ALARM_NAME) return;
    leerSupraTubeHabilitado()
        .then(isOn => {
            if (isOn) sincronizarBrilloRubi(true, { inmediato: true });
            else detenerBrilloRubi({ limpiarAlarma: true });
        })
        .catch(() => {});
});

chrome.tabs?.onActivated?.addListener?.(() => {
    if (masterEnabledCache && !shineActive && !shinePauseTimer) {
        sincronizarBrilloRubi(true, { inmediato: false });
    }
});

chrome.runtime.onStartup?.addListener(() => {
    leerSupraTubeHabilitado()
        .then(async isOn => {
            await actualizarIconoExtension(isOn);
            if (isOn) {
                sincronizarBrilloRubi(true, { inmediato: true });
                await asegurarUserScriptDesdeCache();
                verificarActualizacionAutomaticaEnFondo({ forzar: true }).catch(() => {});
            }
        })
        .catch(() => {});
});

chrome.runtime.onInstalled.addListener(async details => {
    let masterOn = true;
    try {
        const prev = await chrome.storage.local.get(SETTINGS_KEY);
        const mergedSettings = {
            ...DEFAULT_SETTINGS_SYNC,
            ...(prev?.[SETTINGS_KEY] && typeof prev[SETTINGS_KEY] === 'object' ? prev[SETTINGS_KEY] : {})
        };
        masterOn = mergedSettings.enabled !== false;
        await chrome.storage.local.set({ [SETTINGS_KEY]: mergedSettings });
    } catch {
        // Ignorar si storage aún no está listo.
    }
    await actualizarIconoExtension(masterOn);
    if (masterOn) {
        sincronizarBrilloRubi(true, { inmediato: true });
    }

    if (details?.reason === 'update' || details?.reason === 'install') {
        try {
            if (tieneSoporteUserScripts()) {
                await chrome.userScripts.unregister({ ids: [USER_SCRIPT_ID] });
            }
        } catch {
            // No había versión previa registrada.
        }
        try {
            await chrome.storage.local.remove?.(CACHE_KEY);
        } catch {
            // Ignorar si no había caché previa.
        }
        if (masterOn) {
            actualizarScriptsDesdeGithub().catch(() => {});
        }
        return;
    }

    if (masterOn) {
        asegurarUserScriptDesdeCache().catch(() => {});
    }
});

const WHISPER_SESSION_KEY = 'supratube_whisper_session';
let whisperOffscreenPromise = null;
let activeWhisperTabId = null;
let activeWhisperVideoId = '';
let activeWhisperManualForce = false;
let whisperControlSeq = 0;

function getWhisperSessionStore() {
    return chrome.storage?.session || chrome.storage?.local || null;
}

function saveActiveWhisperSession(tabId, videoId) {
    try {
        const store = getWhisperSessionStore();
        store?.set?.({ [WHISPER_SESSION_KEY]: { tabId, videoId, ts: Date.now() } })?.catch?.(() => {});
    } catch {}
}

function clearActiveWhisperSession() {
    try {
        const store = getWhisperSessionStore();
        store?.remove?.(WHISPER_SESSION_KEY)?.catch?.(() => {});
    } catch {}
}

async function restoreActiveWhisperSession() {
    try {
        const store = getWhisperSessionStore();
        if (!store?.get) return null;
        const data = await store.get(WHISPER_SESSION_KEY);
        const rec = data?.[WHISPER_SESSION_KEY];
        if (rec && Number.isInteger(rec.tabId) && rec.videoId && Date.now() - (Number(rec.ts) || 0) < 30 * 60 * 1000) {
            return rec;
        }
    } catch {}
    return null;
}

async function ensureWhisperOffscreen() {
    if (!chrome.offscreen?.createDocument) {
        throw new Error('offscreen API no disponible');
    }
    if (typeof chrome.runtime.getContexts === 'function') {
        const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
        if (contexts.length > 0) return;
    }
    if (!whisperOffscreenPromise) {
        whisperOffscreenPromise = chrome.offscreen
            .createDocument({
                url: 'offscreen.html',
                reasons: ['WORKERS', 'AUDIO_PLAYBACK'],
                justification: 'Ejecutar Whisper WebGPU/WASM local cuando YouTube no tiene subtítulos'
            })
            .finally(() => {
                whisperOffscreenPromise = null;
            });
    }
    await whisperOffscreenPromise;
}

// Reintenta hasta 25 veces mientras offscreen.html termina de cargar su módulo (patrón Chan2TXT).
async function sendMessageToOffscreenWithRetry(payload) {
    await ensureWhisperOffscreen();
    let lastErr = null;
    for (let i = 0; i < 25; i++) {
        try {
            return await chrome.runtime.sendMessage({
                target: 'offscreen',
                ...payload
            });
        } catch (err) {
            lastErr = err;
            const msg = String(err?.message || err || '');
            if (!/Receiving end does not exist|message port closed/i.test(msg)) {
                throw err;
            }
            await new Promise(r => setTimeout(r, 120));
        }
    }
    throw lastErr || new Error('Offscreen no respondió tras inicializar');
}

if (chrome.tabs?.onRemoved?.addListener) {
    chrome.tabs.onRemoved.addListener(tabId => {
        if (tabId === activeWhisperTabId) {
            const vid = activeWhisperVideoId;
            activeWhisperTabId = null;
            activeWhisperVideoId = '';
            activeWhisperManualForce = false;
            chrome.runtime.sendMessage({ target: 'offscreen', type: 'STOP', videoId: vid }).catch(() => {});
        }
    });
}

chrome.runtime.onMessage.addListener((mensaje, sender, enviarRespuesta) => {
    if (!mensaje || typeof mensaje !== 'object') return false;
    if (mensaje.target === 'offscreen') return false;

    if (mensaje.action === 'SUPRATUBE_WHISPER_START') {
        if (!sender.tab?.id || !mensaje.videoId) {
            enviarRespuesta({ ok: false, error: 'Falta tabId o videoId' });
            return false;
        }
        const isSilentBg = Boolean(mensaje.silentBackground);
        if (activeWhisperTabId !== null && activeWhisperTabId !== sender.tab.id && activeWhisperManualForce && isSilentBg) {
            enviarRespuesta({ ok: false, error: 'foreground_active' });
            return false;
        }
        const prevTabId = activeWhisperTabId;
        const prevVid = activeWhisperVideoId;
        const seq = ++whisperControlSeq;
        activeWhisperTabId = sender.tab.id;
        activeWhisperVideoId = String(mensaje.videoId);
        activeWhisperManualForce = Boolean(mensaje.manualForce);
        saveActiveWhisperSession(activeWhisperTabId, activeWhisperVideoId);
        if (prevTabId !== null && prevTabId !== activeWhisperTabId && chrome.tabs?.sendMessage) {
            chrome.tabs
                .sendMessage(prevTabId, { action: 'SUPRATUBE_WHISPER_EVENT', payload: { kind: 'preempted', videoId: prevVid } })
                .catch(() => {});
        }
        sendMessageToOffscreenWithRetry({
            type: 'INIT',
            tabId: sender.tab.id,
            videoId: activeWhisperVideoId,
            targetLang: mensaje.targetLang || 'es',
            spokenLang: mensaje.spokenLang || '',
            asrEngine: mensaje.asrEngine || 'turbo',
            aiAudioLang: mensaje.aiAudioLang || 'auto',
            manualForce: Boolean(mensaje.manualForce),
            workerCount: Math.max(1, Math.min(2, Number(mensaje.workerCount) || 2))
        })
            .then(() => {
                if (seq === whisperControlSeq) enviarRespuesta({ ok: true });
                else enviarRespuesta({ ok: true });
            })
            .catch(err => enviarRespuesta({ ok: false, error: err?.message || 'Error iniciando Whisper' }));
        return true;
    }

    if (mensaje.action === 'SUPRATUBE_WHISPER_PCM') {
        if (sender.tab?.id === activeWhisperTabId && mensaje.videoId === activeWhisperVideoId) {
            chrome.runtime
                .sendMessage({
                    target: 'offscreen',
                    type: 'PCM',
                    videoId: activeWhisperVideoId,
                    samples: mensaje.samples,
                    videoTime: mensaje.videoTime,
                    rms: mensaje.rms
                })
                .catch(() => {});
        }
        return false;
    }

    if (mensaje.action === 'SUPRATUBE_WHISPER_RESET') {
        if (sender.tab?.id === activeWhisperTabId && mensaje.videoId === activeWhisperVideoId) {
            chrome.runtime.sendMessage({ target: 'offscreen', type: 'RESET', videoId: activeWhisperVideoId }).catch(() => {});
        }
        return false;
    }

    if (mensaje.action === 'SUPRATUBE_WHISPER_SEGMENT') {
        if ((activeWhisperTabId === null || !activeWhisperVideoId) && sender.tab?.id && mensaje.videoId) {
            activeWhisperTabId = sender.tab.id;
            activeWhisperVideoId = String(mensaje.videoId);
            saveActiveWhisperSession(activeWhisperTabId, activeWhisperVideoId);
        }
        if (sender.tab?.id !== activeWhisperTabId || mensaje.videoId !== activeWhisperVideoId) {
            enviarRespuesta({ ok: false, error: 'Sesión Whisper inactiva' });
            return false;
        }
        sendMessageToOffscreenWithRetry({
            type: 'TRANSCRIBE_SEGMENT',
            videoId: activeWhisperVideoId,
            workerIndex: Number.isInteger(mensaje.workerIndex) ? mensaje.workerIndex : 0,
            segId: mensaje.segId || '',
            startSec: mensaje.startSec || 0,
            endSec: mensaje.endSec || 0,
            validStartSec: mensaje.validStartSec,
            validEndSec: mensaje.validEndSec,
            fastFirst: Boolean(mensaje.fastFirst),
            pcm16B64: mensaje.pcm16B64 || ''
        })
            .then(() => enviarRespuesta({ ok: true }))
            .catch(err => enviarRespuesta({ ok: false, error: err?.message || 'Error enviando segmento' }));
        return true;
    }

    if (mensaje.action === 'SUPRATUBE_WHISPER_STOP') {
        const seq = ++whisperControlSeq;
        if (!activeWhisperTabId || sender.tab?.id === activeWhisperTabId) {
            const shouldStopOffscreen = !mensaje.videoId || mensaje.videoId === activeWhisperVideoId;
            const vid = mensaje.videoId || activeWhisperVideoId;
            if (shouldStopOffscreen && seq === whisperControlSeq) {
                activeWhisperTabId = null;
                activeWhisperVideoId = '';
                activeWhisperManualForce = false;
                clearActiveWhisperSession();
            }
            if (shouldStopOffscreen) {
                chrome.runtime.sendMessage({ target: 'offscreen', type: 'STOP', videoId: vid }).catch(() => {});
            }
        }
        return false;
    }

    if (mensaje.type === 'SUPRATUBE_WHISPER_EVENT') {
        const directTab = activeWhisperTabId !== null
            ? activeWhisperTabId
            : (Number.isInteger(mensaje.tabId) ? mensaje.tabId : null);
        if (directTab !== null) {
            if (activeWhisperTabId === null) {
                activeWhisperTabId = directTab;
                if (!activeWhisperVideoId && mensaje.payload?.videoId) {
                    activeWhisperVideoId = String(mensaje.payload.videoId);
                }
            }
            if (chrome.tabs?.sendMessage) {
                chrome.tabs
                    .sendMessage(directTab, { action: 'SUPRATUBE_WHISPER_EVENT', payload: mensaje.payload })
                    .catch(() => {});
            }
            return false;
        }
        restoreActiveWhisperSession().then(rec => {
            if (rec?.tabId != null && chrome.tabs?.sendMessage) {
                activeWhisperTabId = rec.tabId;
                activeWhisperVideoId = rec.videoId;
                chrome.tabs
                    .sendMessage(rec.tabId, { action: 'SUPRATUBE_WHISPER_EVENT', payload: mensaje.payload })
                    .catch(() => {});
            }
        });
        return false;
    }

    if (mensaje.action === 'SUPRATUBE_ABORT') {
        const ctrl = controladoresActivos.get(mensaje.requestId);
        if (ctrl) {
            controladoresActivos.delete(mensaje.requestId);
            try {
                ctrl.abort();
            } catch {
                // La petición ya estaba cerrada.
            }
        }
        enviarRespuesta({ ok: true });
        return false;
    }

    if (mensaje.action === 'SUPRATUBE_HTTP_REQUEST') {
        const {
            requestId,
            url,
            method = 'GET',
            headers = {},
            body,
            anonymous = false,
            responseType = 'text',
            timeout = 12000
        } = mensaje;
        const ctrl = new AbortController();
        if (requestId) controladoresActivos.set(requestId, ctrl);

        const reloj = setTimeout(() => ctrl.abort(), timeout);
        const finalBody = method === 'GET' || method === 'HEAD' ? undefined : body;

        fetch(url, {
            method,
            headers,
            body: finalBody,
            credentials: anonymous ? 'omit' : 'include',
            cache: 'no-store',
            redirect: 'follow',
            signal: ctrl.signal
        })
            .then(async r => {
                if (responseType === 'base64') {
                    const ab = await r.arrayBuffer();
                    const u8 = new Uint8Array(ab);
                    let bin = '';
                    for (let i = 0; i < u8.length; i += 8192) {
                        bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
                    }
                    const base64 = btoa(bin);
                    enviarRespuesta({
                        status: r.status,
                        text: '',
                        base64,
                        finalUrl: r.url || url
                    });
                    return;
                }
                const text = await r.text();
                enviarRespuesta({
                    status: r.status,
                    text,
                    finalUrl: r.url || url
                });
            })
            .catch(err => {
                enviarRespuesta({
                    error: err?.name === 'AbortError' ? 'Tiempo agotado o cancelado' : (err?.message || 'Error de red')
                });
            })
            .finally(() => {
                clearTimeout(reloj);
                if (requestId) controladoresActivos.delete(requestId);
            });

        return true;
    }

    if (mensaje.action === 'SUPRATUBE_SET_ENABLED') {
        const nextEnabled = Boolean(mensaje.enabled);
        chrome.storage.local
            .get(SETTINGS_KEY)
            .then(async datos => {
                const prev = datos?.[SETTINGS_KEY] && typeof datos[SETTINGS_KEY] === 'object' ? datos[SETTINGS_KEY] : {};
                await chrome.storage.local.set({ [SETTINGS_KEY]: { ...DEFAULT_SETTINGS_SYNC, ...prev, enabled: nextEnabled } });
                const res = await aplicarEstadoMaestroExtension(nextEnabled);
                enviarRespuesta(res);
            })
            .catch(err => {
                enviarRespuesta({ ok: false, error: err?.message || 'Error cambiando estado' });
            });
        return true;
    }

    if (mensaje.action === 'SUPRATUBE_GET_STATUS') {
        chrome.storage.local
            .get([CACHE_KEY, SETTINGS_KEY])
            .then(datos => {
                const c = datos[CACHE_KEY];
                const isEnabled = datos?.[SETTINGS_KEY]?.enabled !== false;
                enviarRespuesta({
                    ok: true,
                    enabled: isEnabled,
                    swVersion: EXT_VERSION,
                    cache: c
                        ? {
                              sha: c.sha,
                              shaCorto: c.shaCorto,
                              mensajeCommit: c.mensajeCommit,
                              notasActualizacion: Array.isArray(c.notasActualizacion)
                                  ? c.notasActualizacion
                                  : extraerNotasActualizacion(c.modulos?.['config.js'] || '', c.mensajeCommit),
                              fechaCommit: c.fechaCommit,
                              actualizadoEn: c.actualizadoEn,
                              totalModulos: Object.keys(c.modulos || {}).length
                          }
                        : null,
                    userScriptsActivo: tieneSoporteUserScripts(),
                    extensionId: chrome.runtime.id
                });
            })
            .catch(err => {
                enviarRespuesta({ ok: false, error: err?.message || 'Error al leer estado' });
            });
        return true;
    }

    if (mensaje.action === 'SUPRATUBE_UPDATE_SCRIPTS') {
        actualizarScriptsDesdeGithub({ recargarLegado: true })
            .then(res => enviarRespuesta(res))
            .catch(err =>
                enviarRespuesta({ ok: false, error: err?.message || 'Error al actualizar desde GitHub' })
            );
        return true;
    }

    if (mensaje.action === 'SUPRATUBE_INIT_TAB') {
        leerSupraTubeHabilitado()
            .then(async isOn => {
                await actualizarIconoExtension(isOn);
                if (!isOn) {
                    enviarRespuesta({ inyectadoRemoto: false, inyectadoLocalMain: false, desactivado: true });
                    return;
                }
                sincronizarBrilloRubi(true, { inmediato: true });
                const info = await asegurarUserScriptDesdeCache();
                if (info.activo) {
                    if (info.registradoAhora && sender.tab?.id && info.cache?.codigoCompilado) {
                        await ejecutarCodigoEnPestana(sender.tab.id, info.cache.codigoCompilado);
                    }
                    enviarRespuesta({ inyectadoRemoto: true });
                    verificarActualizacionAutomaticaEnFondo().catch(() => {});
                    return;
                }

                let inyectadoLocalMain = false;
                if (sender.tab?.id) {
                    inyectadoLocalMain = await inyectarScriptLocalEnMain(sender.tab.id, sender.frameId);
                }
                enviarRespuesta({ inyectadoRemoto: false, inyectadoLocalMain });
                verificarActualizacionAutomaticaEnFondo().catch(() => {});
            })
            .catch(() => {
                enviarRespuesta({ inyectadoRemoto: false, inyectadoLocalMain: false });
            });
        return true;
    }

    return false;
});
