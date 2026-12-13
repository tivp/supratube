// Popup de SupraTube: toggles persistentes y sincronización de módulos desde GitHub.

import { DEFAULT_SETTINGS } from './modules/config.js';

const SETTINGS_KEY = 'supratube_settings';
const EXT_VERSION = chrome.runtime?.getManifest?.()?.version || '1.0.21';
const MODEL_BENCH_SCORES = Object.freeze({
    turbo: Object.freeze({ nota: '8,52/10', t1: '88,0%', t2: '71,2%', t3: '86,3%' }),
    parakeet: Object.freeze({ nota: '8,27/10', t1: '83,8%', t2: '69,6%', t3: '82,1%' }),
    small: Object.freeze({ nota: '8,17/10', t1: '80,8%', t2: '67,2%', t3: '78,9%' })
});
const checkboxes = Array.from(document.querySelectorAll('input[data-setting]'));
const selects = Array.from(document.querySelectorAll('select[data-setting]'));
const notaModeloEl = document.getElementById('pruebas-modelo-nota');
const prueba1El = document.getElementById('prueba-score-1');
const prueba2El = document.getElementById('prueba-score-2');
const prueba3El = document.getElementById('prueba-score-3');
const btnActualizar = document.getElementById('btn-actualizar-scripts');
const estadoEl = document.getElementById('estado-actualizacion');
const btnPermiso = document.getElementById('btn-permiso-userscripts');

let extensionIdActual = '';

function actualizarTarjetaPruebas(engine) {
    const info = MODEL_BENCH_SCORES[engine] || MODEL_BENCH_SCORES.turbo;
    if (notaModeloEl) notaModeloEl.textContent = info.nota;
    if (prueba1El) prueba1El.textContent = info.t1;
    if (prueba2El) prueba2El.textContent = info.t2;
    if (prueba3El) prueba3El.textContent = info.t3;
}

function leerTogglesDOM() {
    const out = { ...DEFAULT_SETTINGS };
    for (const cb of checkboxes) {
        const key = cb.dataset.setting;
        if (key) out[key] = Boolean(cb.checked);
    }
    for (const sel of selects) {
        const key = sel.dataset.setting;
        if (key) out[key] = sel.value || DEFAULT_SETTINGS[key];
    }
    return out;
}

function aplicarTogglesDOM(settings) {
    const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    for (const cb of checkboxes) {
        const key = cb.dataset.setting;
        if (key && key in merged) {
            cb.checked = Boolean(merged[key]);
        }
    }
    for (const sel of selects) {
        const key = sel.dataset.setting;
        if (!key) continue;
        const val = String(merged[key] || DEFAULT_SETTINGS[key] || '');
        const hasOption = Array.from(sel.options).some(opt => opt.value === val);
        sel.value = hasOption ? val : String(DEFAULT_SETTINGS[key] || '');
    }
    actualizarTarjetaPruebas(merged.asrEngine);
}

actualizarTarjetaPruebas(DEFAULT_SETTINGS.asrEngine);

chrome.storage.local.get(SETTINGS_KEY, datos => {
    if (!chrome.runtime.lastError) {
        aplicarTogglesDOM(datos?.[SETTINGS_KEY]);
    }
});

for (const el of [...checkboxes, ...selects]) {
    el.addEventListener('change', () => {
        const next = leerTogglesDOM();
        actualizarTarjetaPruebas(next.asrEngine);
        chrome.storage.local.set({ [SETTINGS_KEY]: next });
    });
}

function mostrarEstado(texto, tipo = '') {
    estadoEl.textContent = texto;
    estadoEl.className = tipo ? `estado-sync ${tipo}` : 'estado-sync';
}

function pintarEstadoGuardado(respuesta) {
    if (!respuesta || !respuesta.ok) {
        mostrarEstado(respuesta?.error || `Usando versión local v${EXT_VERSION}`);
        return;
    }

    extensionIdActual = respuesta.extensionId || chrome.runtime.id;
    btnPermiso.hidden = Boolean(respuesta.userScriptsActivo);

    if (respuesta.cache) {
        const c = respuesta.cache;
        const avisoPermiso = respuesta.userScriptsActivo
            ? ''
            : ' · Activa "Permitir scripts de usuario" para aplicar los cambios en vivo';
        mostrarEstado(
            `Sincronizado #${c.shaCorto} (${c.mensajeCommit}) · ${c.actualizadoEn}${avisoPermiso}`,
            respuesta.userScriptsActivo ? 'ok' : ''
        );
    } else if (!respuesta.userScriptsActivo) {
        mostrarEstado(
            `Usando módulos locales v${EXT_VERSION}. Activa "Permitir scripts de usuario" para auto-actualizar desde GitHub.`
        );
    } else {
        mostrarEstado(`Usando módulos locales v${EXT_VERSION}. Pulsa el botón para traer la última versión de GitHub.`);
    }
}

chrome.runtime.sendMessage({ action: 'SUPRATUBE_GET_STATUS' }, respuesta => {
    if (chrome.runtime.lastError) {
        mostrarEstado(`Usando versión local v${EXT_VERSION}`);
        return;
    }
    pintarEstadoGuardado(respuesta);
});

btnActualizar.addEventListener('click', () => {
    btnActualizar.disabled = true;
    const textoOriginal = btnActualizar.textContent;
    btnActualizar.textContent = 'Actualizando desde GitHub...';
    mostrarEstado('Descargando módulos desde GitHub...');

    chrome.runtime.sendMessage({ action: 'SUPRATUBE_UPDATE_SCRIPTS' }, respuesta => {
        btnActualizar.disabled = false;
        btnActualizar.textContent = textoOriginal;

        if (chrome.runtime.lastError) {
            mostrarEstado(`Error: ${chrome.runtime.lastError.message}`, 'error');
            return;
        }

        if (!respuesta || !respuesta.ok) {
            mostrarEstado(`Error: ${respuesta?.error || 'No se pudo actualizar'}`, 'error');
            return;
        }

        btnPermiso.hidden = Boolean(respuesta.userScriptsActivo);

        const c = respuesta.cache;
        const extraTabs = respuesta.pestanasActualizadas
            ? ` · ${respuesta.pestanasActualizadas} pestaña(s) actualizada(s)`
            : '';

        if (respuesta.userScriptsActivo) {
            mostrarEstado(
                `¡Actualizado! Commit #${c.shaCorto} (${c.mensajeCommit}) · ${c.actualizadoEn}${extraTabs}`,
                'ok'
            );
        } else {
            mostrarEstado(
                `Descargado #${c.shaCorto}, pero falta activar "Permitir scripts de usuario" en los detalles de la extensión.`,
                'error'
            );
        }

        if (!respuesta.swVersion) {
            try {
                if (localStorage.getItem('supratube_sw_upgraded') !== EXT_VERSION) {
                    localStorage.setItem('supratube_sw_upgraded', EXT_VERSION);
                    setTimeout(() => chrome.runtime.reload(), 500);
                }
            } catch {}
        }
    });
});

btnPermiso.addEventListener('click', () => {
    const id = extensionIdActual || chrome.runtime.id;
    chrome.tabs.create({ url: `chrome://extensions/?id=${id}` });
});
