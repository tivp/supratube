// Popup de SupraTube: toggles persistentes y sincronización de módulos desde GitHub.

import { DEFAULT_SETTINGS } from './modules/config.js';

const SETTINGS_KEY = 'supratube_settings';
const POPUP_THEME_KEY = 'supratube_popup_theme';
const EXT_VERSION = chrome.runtime?.getManifest?.()?.version || '1.0.28';
const MODEL_BENCH_SCORES = Object.freeze({
    turbo: Object.freeze({ nota: '6,16/10', es: '79,3%', en: '81,3%', ru: '75,3%', zh: '40,0%', ja: '19,9%' }),
    'large-v3': Object.freeze({ nota: '5,91/10', es: '76,2%', en: '81,6%', ru: '72,4%', zh: '42,3%', ja: '21,4%' }),
    medium: Object.freeze({ nota: '5,91/10', es: '76,4%', en: '76,4%', ru: '67,3%', zh: '42,2%', ja: '21,5%' }),
    'large-v2': Object.freeze({ nota: '5,78/10', es: '75,3%', en: '75,7%', ru: '70,5%', zh: '42,1%', ja: '20,9%' }),
    small: Object.freeze({ nota: '5,68/10', es: '69,0%', en: '74,4%', ru: '64,8%', zh: '37,8%', ja: '20,5%' }),
    base: Object.freeze({ nota: '4,92/10', es: '56,1%', en: '66,8%', ru: '49,7%', zh: '32,9%', ja: '17,8%' }),
    tiny: Object.freeze({ nota: '4,29/10', es: '48,9%', en: '60,5%', ru: '36,4%', zh: '29,7%', ja: '11,9%' }),
    parakeet: Object.freeze({ nota: '3,86/10', es: '77,5%', en: '71,1%', ru: '20,5%', zh: '0,0%', ja: '0,0%' })
});
const checkboxes = Array.from(document.querySelectorAll('input[data-setting]'));
const selects = Array.from(document.querySelectorAll('select[data-setting]'));
const notaModeloEl = document.getElementById('pruebas-modelo-nota');
const pruebaEsEl = document.getElementById('prueba-score-es');
const pruebaEnEl = document.getElementById('prueba-score-en');
const pruebaRuEl = document.getElementById('prueba-score-ru');
const pruebaZhEl = document.getElementById('prueba-score-zh');
const pruebaJaEl = document.getElementById('prueba-score-ja');
const btnActualizar = document.getElementById('btn-actualizar-scripts');
const estadoEl = document.getElementById('estado-actualizacion');
const btnPermiso = document.getElementById('btn-permiso-userscripts');
const btnTema = document.getElementById('btn-tema-popup');
const iconoSol = btnTema?.querySelector('.icono-sol');
const iconoLuna = btnTema?.querySelector('.icono-luna');

const filaTraduccionEl = document.getElementById('fila-idioma-traduccion');
const aiTranslateCb = checkboxes.find(cb => cb.dataset.setting === 'aiTranslate');
const aiTranslateLangSel = selects.find(sel => sel.dataset.setting === 'aiTranslateLang');

function aplicarTemaPopup(tema) {
    const esDia = tema === 'light';
    document.body.classList.toggle('tema-dia', esDia);
    if (iconoSol) {
        iconoSol.style.display = esDia ? 'none' : 'block';
        if (esDia) iconoSol.setAttribute('hidden', '');
        else iconoSol.removeAttribute('hidden');
    }
    if (iconoLuna) {
        iconoLuna.style.display = esDia ? 'block' : 'none';
        if (esDia) iconoLuna.removeAttribute('hidden');
        else iconoLuna.setAttribute('hidden', '');
    }
    if (btnTema) {
        const label = esDia ? 'Cambiar a tema noche' : 'Cambiar a tema día';
        btnTema.title = label;
        btnTema.setAttribute('aria-label', label);
        btnTema.setAttribute('aria-pressed', String(esDia));
    }
}

try {
    aplicarTemaPopup(localStorage.getItem(POPUP_THEME_KEY) || 'dark');
} catch {
    aplicarTemaPopup('dark');
}

chrome.storage.local.get(POPUP_THEME_KEY, datos => {
    if (!chrome.runtime.lastError && datos?.[POPUP_THEME_KEY]) {
        const tema = datos[POPUP_THEME_KEY] === 'light' ? 'light' : 'dark';
        aplicarTemaPopup(tema);
        try { localStorage.setItem(POPUP_THEME_KEY, tema); } catch {}
    }
});

if (btnTema) {
    btnTema.addEventListener('click', () => {
        const next = document.body.classList.contains('tema-dia') ? 'dark' : 'light';
        aplicarTemaPopup(next);
        try { localStorage.setItem(POPUP_THEME_KEY, next); } catch {}
        chrome.storage.local.set({ [POPUP_THEME_KEY]: next });
    });
}

function syncTranslateControls(enabled) {
    const isOn = Boolean(enabled);
    if (aiTranslateLangSel) aiTranslateLangSel.disabled = !isOn;
    if (filaTraduccionEl) filaTraduccionEl.classList.toggle('disabled', !isOn);
}

let extensionIdActual = '';

function actualizarTarjetaPruebas(engine) {
    const info = MODEL_BENCH_SCORES[engine] || MODEL_BENCH_SCORES.turbo;
    if (notaModeloEl) notaModeloEl.textContent = info.nota;
    if (pruebaEsEl) pruebaEsEl.textContent = info.es;
    if (pruebaEnEl) pruebaEnEl.textContent = info.en;
    if (pruebaRuEl) pruebaRuEl.textContent = info.ru;
    if (pruebaZhEl) pruebaZhEl.textContent = info.zh;
    if (pruebaJaEl) pruebaJaEl.textContent = info.ja;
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
    const asrSelect = selects.find(s => s.dataset.setting === 'asrEngine');
    actualizarTarjetaPruebas(asrSelect?.value || merged.asrEngine);
    syncTranslateControls(Boolean(merged.aiTranslate));
}

actualizarTarjetaPruebas(DEFAULT_SETTINGS.asrEngine);
syncTranslateControls(Boolean(DEFAULT_SETTINGS.aiTranslate));

chrome.storage.local.get(SETTINGS_KEY, datos => {
    if (!chrome.runtime.lastError) {
        aplicarTogglesDOM(datos?.[SETTINGS_KEY]);
    }
});

for (const el of [...checkboxes, ...selects]) {
    el.addEventListener('change', () => {
        const next = leerTogglesDOM();
        actualizarTarjetaPruebas(next.asrEngine);
        syncTranslateControls(Boolean(next.aiTranslate));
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
