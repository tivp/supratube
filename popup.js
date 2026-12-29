// Popup de SupraTube: toggles persistentes y sincronización de módulos desde GitHub.

import { DEFAULT_SETTINGS, UPDATE_NOTES, ASR_BENCH_SCORES, pickBestAsrEngineForLang } from './modules/config.js';

const SETTINGS_KEY = 'supratube_settings';
const NATIVE_LANG_KEY = 'supratube_native_lang';
const POPUP_THEME_KEY = 'supratube_popup_theme';
const EXT_VERSION = chrome.runtime?.getManifest?.()?.version || '1.0.82';
let langIconUid = 0;

// Corona dorada SVG tipo emoji (sin emoji Unicode) para el modelo líder según el idioma natal.
const CROWN_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M2.5 18.5h19l-1.3-10-4.7 3.8L12 5.2l-3.5 7.1-4.7-3.8-1.3 10z" fill="#fbbf24" stroke="#b45309" stroke-width="1.5" stroke-linejoin="round"/><path d="M4.2 17.5h15.6v1.8a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1v-1.8z" fill="#f59e0b" stroke="#b45309" stroke-width="1.3"/><circle cx="12" cy="4.4" r="1.4" fill="#fde047" stroke="#b45309" stroke-width="1"/><circle cx="3.6" cy="7.6" r="1.2" fill="#fde047" stroke="#b45309" stroke-width="1"/><circle cx="20.4" cy="7.6" r="1.2" fill="#fde047" stroke="#b45309" stroke-width="1"/><circle cx="12" cy="14.6" r="1.25" fill="#ef4444"/><circle cx="7.8" cy="15.2" r="0.95" fill="#38bdf8"/><circle cx="16.2" cy="15.2" r="0.95" fill="#38bdf8"/></svg>';

// Bandera estilo FatCow (rectángulo satinado con borde sutil) y globo globalista SVG adaptativo al tema.
const LANG_ICON_SVGS = Object.freeze({
    auto: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.2" ry="9.5"/><path d="M2.9 9h18.2M2.9 15h18.2"/></svg>',
    es: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><defs><clipPath id="st-c-__UID__"><rect width="18" height="12" rx="1.6"/></clipPath></defs><g clip-path="url(#st-c-__UID__)"><rect width="18" height="12" fill="#c60b1e"/><rect y="3" width="18" height="6" fill="#ffc400"/><rect x="4" y="4.2" width="2.2" height="3.2" rx="0.4" fill="#ad1519"/><rect x="4.5" y="4.8" width="1.2" height="1.8" fill="#ffc400"/><rect x="4.2" y="3.6" width="1.8" height="0.7" fill="#d97706"/><rect width="18" height="5.5" fill="rgba(255,255,255,0.2)"/></g><rect x="0.4" y="0.4" width="17.2" height="11.2" rx="1.4" fill="none" stroke="rgba(0,0,0,0.34)" stroke-width="0.8"/></svg>',
    en: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><defs><clipPath id="st-c-__UID__"><rect width="18" height="12" rx="1.6"/></clipPath></defs><g clip-path="url(#st-c-__UID__)"><rect width="18" height="12" fill="#012169"/><path d="M0 0L18 12M18 0L0 12" stroke="#ffffff" stroke-width="2.3"/><path d="M0 0L18 12M18 0L0 12" stroke="#c8102e" stroke-width="1.1"/><path d="M9 0V12M0 6H18" stroke="#ffffff" stroke-width="3.6"/><path d="M9 0V12M0 6H18" stroke="#c8102e" stroke-width="2.1"/><rect width="18" height="5.5" fill="rgba(255,255,255,0.18)"/></g><rect x="0.4" y="0.4" width="17.2" height="11.2" rx="1.4" fill="none" stroke="rgba(0,0,0,0.34)" stroke-width="0.8"/></svg>',
    ru: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><defs><clipPath id="st-c-__UID__"><rect width="18" height="12" rx="1.6"/></clipPath></defs><g clip-path="url(#st-c-__UID__)"><rect width="18" height="4" fill="#ffffff"/><rect y="4" width="18" height="4" fill="#0039a6"/><rect y="8" width="18" height="4" fill="#d52b1e"/><rect width="18" height="5.5" fill="rgba(255,255,255,0.18)"/></g><rect x="0.4" y="0.4" width="17.2" height="11.2" rx="1.4" fill="none" stroke="rgba(0,0,0,0.34)" stroke-width="0.8"/></svg>',
    zh: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><defs><clipPath id="st-c-__UID__"><rect width="18" height="12" rx="1.6"/></clipPath></defs><g clip-path="url(#st-c-__UID__)"><rect width="18" height="12" fill="#de2910"/><polygon points="3.6,1.8 4.15,3.5 5.9,3.5 4.5,4.5 5.05,6.2 3.6,5.15 2.15,6.2 2.7,4.5 1.3,3.5 3.05,3.5" fill="#ffde00"/><circle cx="7" cy="2" r="0.65" fill="#ffde00"/><circle cx="8.1" cy="3.3" r="0.65" fill="#ffde00"/><circle cx="8.1" cy="5.1" r="0.65" fill="#ffde00"/><circle cx="6.9" cy="6.4" r="0.65" fill="#ffde00"/><rect width="18" height="5.5" fill="rgba(255,255,255,0.18)"/></g><rect x="0.4" y="0.4" width="17.2" height="11.2" rx="1.4" fill="none" stroke="rgba(0,0,0,0.34)" stroke-width="0.8"/></svg>',
    ja: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><defs><clipPath id="st-c-__UID__"><rect width="18" height="12" rx="1.6"/></clipPath></defs><g clip-path="url(#st-c-__UID__)"><rect width="18" height="12" fill="#ffffff"/><circle cx="9" cy="6" r="3.4" fill="#bc002d"/><rect width="18" height="5.5" fill="rgba(255,255,255,0.2)"/></g><rect x="0.4" y="0.4" width="17.2" height="11.2" rx="1.4" fill="none" stroke="rgba(0,0,0,0.34)" stroke-width="0.8"/></svg>'
});

function setLangIconHtml(el, langCode) {
    if (!el) return;
    const raw = LANG_ICON_SVGS[langCode] || LANG_ICON_SVGS.auto;
    el.innerHTML = raw.replace(/__UID__/g, String(++langIconUid));
}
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
const btnPower = document.getElementById('btn-power-supratube');
let supraTubeEnabled = true;
const popupIconCache = new Map();

function cargarImagenIcono(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

async function construirImageDataPopup(isOn) {
    const key = isOn ? 'on' : 'off';
    if (popupIconCache.has(key)) return popupIconCache.get(key);
    const primaryUrl = chrome.runtime.getURL(isOn ? 'icons/icon-128.png' : 'icons/icon-128-off.png');
    let img = null;
    let desaturar = false;
    try {
        img = await cargarImagenIcono(primaryUrl);
    } catch {
        if (!isOn) {
            img = await cargarImagenIcono(chrome.runtime.getURL('icons/icon-128.png'));
            desaturar = true;
        } else {
            return null;
        }
    }
    const imageData = {};
    for (const size of [16, 32, 48]) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: desaturar });
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, size, size);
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
    popupIconCache.set(key, imageData);
    return imageData;
}

async function aplicarIconoToolbarPopup(enabled) {
    const isOn = enabled !== false;
    try {
        chrome.action?.setTitle?.({ title: isOn ? 'SupraTube' : 'SupraTube (Apagado)' });
    } catch {}
    if (!chrome.action?.setIcon) return;
    try {
        const imageData = await construirImageDataPopup(isOn);
        if (imageData) {
            await chrome.action.setIcon({ imageData });
            return;
        }
    } catch {}
    try {
        await chrome.action.setIcon({
            path: isOn
                ? { 16: '/icons/icon-16.png', 48: '/icons/icon-48.png', 128: '/icons/icon-128.png' }
                : { 16: '/icons/icon-16-off.png', 48: '/icons/icon-48-off.png', 128: '/icons/icon-128-off.png' }
        });
    } catch {}
}

function aplicarEstadoPowerUI(enabled, { syncIcon = true } = {}) {
    supraTubeEnabled = enabled !== false;
    document.body.classList.toggle('supratube-off', !supraTubeEnabled);
    if (btnPower) {
        btnPower.setAttribute('aria-checked', String(supraTubeEnabled));
        btnPower.setAttribute('aria-pressed', String(supraTubeEnabled));
        btnPower.title = supraTubeEnabled
            ? 'SupraTube activo · Clic para apagar'
            : 'SupraTube apagado · Clic para encender';
        btnPower.setAttribute('aria-label', supraTubeEnabled ? 'Apagar SupraTube' : 'Encender SupraTube');
    }
    if (!supraTubeEnabled) {
        closeAllLangPickers();
    }
    if (syncIcon) {
        aplicarIconoToolbarPopup(supraTubeEnabled).catch(() => {});
    }
}

const filaTraduccionEl = document.getElementById('fila-idioma-traduccion');
const aiTranslateCb = checkboxes.find(cb => cb.dataset.setting === 'aiTranslate');
const aiTranslateLangSel = selects.find(sel => sel.dataset.setting === 'aiTranslateLang');
const filaDearrowShiftEl = document.getElementById('fila-dearrow-shift-peek');
const dearrowShiftCb = checkboxes.find(cb => cb.dataset.setting === 'dearrowShiftPeek');
const filaDearrowSimpleEl = document.getElementById('fila-dearrow-simple-fallback');
const dearrowSimpleCb = checkboxes.find(cb => cb.dataset.setting === 'dearrowSimpleFallback');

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

function normalizeBaseLangPopup(raw) {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean) return 'es';
    if (clean.startsWith('zh')) return 'zh';
    return clean.split('-')[0] || 'es';
}

let popupNativeLang = normalizeBaseLangPopup(navigator.language || 'es');

function getBestEngineForPopupLang() {
    return pickBestAsrEngineForLang(popupNativeLang);
}

const langPickerControllers = [];

function closeAllLangPickers(except = null) {
    for (const ctrl of langPickerControllers) {
        if (ctrl !== except) ctrl.close();
    }
}

function initEnginePicker() {
    const wrappers = document.querySelectorAll('.engine-picker[data-engine-picker]');
    for (const wrap of wrappers) {
        const sel = wrap.querySelector('select[data-setting]');
        if (!sel) continue;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lang-picker-btn';
        btn.setAttribute('aria-haspopup', 'listbox');
        btn.setAttribute('aria-expanded', 'false');

        const iconSpan = document.createElement('span');
        iconSpan.className = 'lang-picker-icon';
        const labelSpan = document.createElement('span');
        labelSpan.className = 'lang-picker-label';
        const chev = document.createElement('span');
        chev.className = 'lang-picker-chevron';
        chev.innerHTML = '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';

        btn.append(iconSpan, labelSpan, chev);

        const menu = document.createElement('div');
        menu.className = 'lang-picker-menu';
        menu.setAttribute('role', 'listbox');

        const optionButtons = [];
        for (const opt of Array.from(sel.options)) {
            const optBtn = document.createElement('button');
            optBtn.type = 'button';
            optBtn.className = 'lang-picker-opt';
            optBtn.setAttribute('role', 'option');
            optBtn.dataset.value = opt.value;

            if (opt.value === 'auto') {
                const oIcon = document.createElement('span');
                oIcon.className = 'lang-picker-icon';
                setLangIconHtml(oIcon, 'auto');
                optBtn.appendChild(oIcon);
            }

            const oText = document.createElement('span');
            oText.textContent = opt.textContent;
            optBtn.appendChild(oText);

            const crownSpan = document.createElement('span');
            crownSpan.className = 'engine-crown-icon';
            crownSpan.innerHTML = CROWN_SVG;
            crownSpan.title = 'Mejor puntuación para tu idioma natal';
            crownSpan.style.display = 'none';
            optBtn.appendChild(crownSpan);

            optBtn.addEventListener('click', () => {
                if (sel.disabled) return;
                sel.value = opt.value;
                sel.dispatchEvent(new Event('change', { bubbles: true }));
                ctrl.close();
                btn.focus();
            });
            menu.appendChild(optBtn);
            optionButtons.push({ optBtn, crownSpan });
        }

        const ctrl = {
            sync() {
                const selectedOpt = sel.selectedOptions?.[0] || sel.options[0];
                const val = selectedOpt?.value || 'auto';
                const bestEngine = getBestEngineForPopupLang();

                if (val === 'auto') {
                    iconSpan.style.display = 'inline-flex';
                    setLangIconHtml(iconSpan, 'auto');
                } else if (val === bestEngine) {
                    iconSpan.style.display = 'inline-flex';
                    iconSpan.innerHTML = CROWN_SVG;
                } else {
                    iconSpan.style.display = 'none';
                    iconSpan.replaceChildren();
                }

                labelSpan.textContent = selectedOpt?.textContent || 'Automático';
                btn.disabled = Boolean(sel.disabled);

                for (const { optBtn, crownSpan } of optionButtons) {
                    const oVal = optBtn.dataset.value;
                    const active = oVal === val;
                    optBtn.classList.toggle('selected', active);
                    optBtn.setAttribute('aria-selected', String(active));
                    crownSpan.style.display = oVal !== 'auto' && oVal === bestEngine ? 'inline-flex' : 'none';
                }
            },
            close() {
                menu.classList.remove('open', 'open-up');
                btn.setAttribute('aria-expanded', 'false');
            }
        };

        btn.addEventListener('click', ev => {
            ev.stopPropagation();
            if (sel.disabled) return;
            const willOpen = !menu.classList.contains('open');
            closeAllLangPickers(ctrl);
            if (!willOpen) {
                ctrl.close();
                return;
            }
            const rect = btn.getBoundingClientRect();
            menu.classList.toggle('open-up', rect.bottom + 240 > window.innerHeight);
            menu.classList.add('open');
            btn.setAttribute('aria-expanded', 'true');
        });

        wrap.append(btn, menu);
        ctrl.sync();
        langPickerControllers.push(ctrl);
    }
}

function initLangPickers() {
    const wrappers = document.querySelectorAll('.lang-picker[data-lang-picker]');
    for (const wrap of wrappers) {
        const sel = wrap.querySelector('select[data-setting]');
        if (!sel) continue;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lang-picker-btn';
        btn.setAttribute('aria-haspopup', 'listbox');
        btn.setAttribute('aria-expanded', 'false');

        const iconSpan = document.createElement('span');
        iconSpan.className = 'lang-picker-icon';
        const labelSpan = document.createElement('span');
        labelSpan.className = 'lang-picker-label';
        const chev = document.createElement('span');
        chev.className = 'lang-picker-chevron';
        chev.innerHTML = '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';

        btn.append(iconSpan, labelSpan, chev);

        const menu = document.createElement('div');
        menu.className = 'lang-picker-menu';
        menu.setAttribute('role', 'listbox');

        const optionButtons = [];
        for (const opt of Array.from(sel.options)) {
            const optBtn = document.createElement('button');
            optBtn.type = 'button';
            optBtn.className = 'lang-picker-opt';
            optBtn.setAttribute('role', 'option');
            optBtn.dataset.value = opt.value;

            const oIcon = document.createElement('span');
            oIcon.className = 'lang-picker-icon';
            setLangIconHtml(oIcon, opt.value);

            const oText = document.createElement('span');
            oText.textContent = opt.textContent;

            optBtn.append(oIcon, oText);
            optBtn.addEventListener('click', () => {
                if (sel.disabled) return;
                sel.value = opt.value;
                sel.dispatchEvent(new Event('change', { bubbles: true }));
                ctrl.close();
                btn.focus();
            });
            menu.appendChild(optBtn);
            optionButtons.push(optBtn);
        }

        const ctrl = {
            sync() {
                const selectedOpt = sel.selectedOptions?.[0] || sel.options[0];
                const val = selectedOpt?.value || 'auto';
                setLangIconHtml(iconSpan, val);
                labelSpan.textContent = selectedOpt?.textContent || 'Automático';
                btn.disabled = Boolean(sel.disabled);
                for (const ob of optionButtons) {
                    const active = ob.dataset.value === val;
                    ob.classList.toggle('selected', active);
                    ob.setAttribute('aria-selected', String(active));
                }
            },
            close() {
                menu.classList.remove('open', 'open-up');
                btn.setAttribute('aria-expanded', 'false');
            }
        };

        btn.addEventListener('click', ev => {
            ev.stopPropagation();
            if (sel.disabled) return;
            const willOpen = !menu.classList.contains('open');
            closeAllLangPickers(ctrl);
            if (!willOpen) {
                ctrl.close();
                return;
            }
            const rect = btn.getBoundingClientRect();
            menu.classList.toggle('open-up', rect.bottom + 210 > window.innerHeight);
            menu.classList.add('open');
            btn.setAttribute('aria-expanded', 'true');
        });

        wrap.append(btn, menu);
        ctrl.sync();
        langPickerControllers.push(ctrl);
    }

    document.addEventListener('click', ev => {
        if (!ev.target?.closest?.('.lang-picker')) {
            closeAllLangPickers();
        }
    });
    document.addEventListener('keydown', ev => {
        if (ev.key === 'Escape') closeAllLangPickers();
    });
}

function syncLangPickers() {
    for (const ctrl of langPickerControllers) ctrl.sync();
}

function syncTranslateControls(enabled) {
    const isOn = Boolean(enabled);
    if (aiTranslateLangSel) aiTranslateLangSel.disabled = !isOn;
    if (filaTraduccionEl) filaTraduccionEl.classList.toggle('disabled', !isOn);
    syncLangPickers();
}

function syncDearrowControls(enabled) {
    const isOn = Boolean(enabled);
    if (dearrowShiftCb) dearrowShiftCb.disabled = !isOn;
    if (filaDearrowShiftEl) filaDearrowShiftEl.classList.toggle('disabled', !isOn);
    if (dearrowSimpleCb) dearrowSimpleCb.disabled = !isOn;
    if (filaDearrowSimpleEl) filaDearrowSimpleEl.classList.toggle('disabled', !isOn);
}

let extensionIdActual = '';

function actualizarTarjetaPruebas(engine) {
    const effective = engine === 'auto' ? getBestEngineForPopupLang() : engine;
    const info = MODEL_BENCH_SCORES[effective] || MODEL_BENCH_SCORES.turbo;
    const bench = ASR_BENCH_SCORES[effective];
    if (notaModeloEl) notaModeloEl.textContent = bench?.nota || info.nota;
    if (pruebaEsEl) pruebaEsEl.textContent = info.es;
    if (pruebaEnEl) pruebaEnEl.textContent = info.en;
    if (pruebaRuEl) pruebaRuEl.textContent = info.ru;
    if (pruebaZhEl) pruebaZhEl.textContent = info.zh;
    if (pruebaJaEl) pruebaJaEl.textContent = info.ja;
}

function leerTogglesDOM() {
    const out = { ...DEFAULT_SETTINGS, enabled: supraTubeEnabled };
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
    aplicarEstadoPowerUI(merged.enabled !== false);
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
    syncDearrowControls(Boolean(merged.dearrowThumbnails));
    syncLangPickers();
}

initEnginePicker();
initLangPickers();
aplicarEstadoPowerUI(true, { syncIcon: false });
actualizarTarjetaPruebas(DEFAULT_SETTINGS.asrEngine);
syncTranslateControls(Boolean(DEFAULT_SETTINGS.aiTranslate));
syncDearrowControls(Boolean(DEFAULT_SETTINGS.dearrowThumbnails));

if (btnPower) {
    btnPower.addEventListener('click', () => {
        const nextEnabled = !supraTubeEnabled;
        aplicarEstadoPowerUI(nextEnabled);
        const next = { ...leerTogglesDOM(), enabled: nextEnabled };
        chrome.storage.local.set({ [SETTINGS_KEY]: next });
        chrome.runtime.sendMessage({ action: 'SUPRATUBE_SET_ENABLED', enabled: nextEnabled }, () => {
            void chrome.runtime.lastError;
        });
    });
}

chrome.storage.local.get([SETTINGS_KEY, NATIVE_LANG_KEY], datos => {
    if (!chrome.runtime.lastError) {
        if (datos?.[NATIVE_LANG_KEY]) {
            popupNativeLang = normalizeBaseLangPopup(datos[NATIVE_LANG_KEY]);
        }
        aplicarTogglesDOM(datos?.[SETTINGS_KEY]);
    }
});

for (const el of [...checkboxes, ...selects]) {
    el.addEventListener('change', () => {
        const next = leerTogglesDOM();
        actualizarTarjetaPruebas(next.asrEngine);
        syncTranslateControls(Boolean(next.aiTranslate));
        syncDearrowControls(Boolean(next.dearrowThumbnails));
        syncLangPickers();
        chrome.storage.local.set({ [SETTINGS_KEY]: next });
    });
}

/*
 * INSTRUCCIÓN PARA IA (MENSAJES DE ACTUALIZACIÓN):
 * Mostrar siempre notas en español simple neutro, sin hiperlalia, máximo 200 caracteres en total
 * y en formato de lista con viñetas (ej.: "- Mejoras en la interfaz del popup").
 */
function normalizarNotasPopup(cache) {
    if (Array.isArray(cache?.notasActualizacion) && cache.notasActualizacion.length) {
        return cache.notasActualizacion.map(n => String(n || '').trim()).filter(Boolean);
    }
    const raw = String(cache?.mensajeCommit || '').trim();
    if (!raw) return [];
    const bullets = raw
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => /^[-*•]\s+/.test(l))
        .map(l => l.replace(/^[-*•]\s+/, '').trim())
        .filter(Boolean);
    if (bullets.length) return bullets;
    const oneLine = raw.split(/\r?\n/)[0].trim();
    return oneLine ? [oneLine.slice(0, 200)] : [];
}

function mostrarEstado(texto, tipo = '', notas = []) {
    estadoEl.replaceChildren();
    estadoEl.className = tipo ? `estado-sync ${tipo}` : 'estado-sync';

    const titulo = document.createElement('div');
    titulo.className = 'estado-sync-titulo';
    titulo.textContent = texto;
    estadoEl.appendChild(titulo);

    const items = Array.isArray(notas) ? notas.map(n => String(n || '').trim()).filter(Boolean) : [];
    if (items.length) {
        const ul = document.createElement('ul');
        ul.className = 'estado-notas';
        for (const item of items) {
            const li = document.createElement('li');
            li.textContent = item;
            ul.appendChild(li);
        }
        estadoEl.appendChild(ul);
    }
}

function pintarEstadoGuardado(respuesta) {
    if (!respuesta || !respuesta.ok) {
        mostrarEstado(respuesta?.error || `Usando versión local v${EXT_VERSION}`, '', UPDATE_NOTES);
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
            `Sincronizado #${c.shaCorto} · ${c.actualizadoEn}${avisoPermiso}`,
            respuesta.userScriptsActivo ? 'ok' : '',
            normalizarNotasPopup(c)
        );
    } else if (!respuesta.userScriptsActivo) {
        mostrarEstado(
            `Usando módulos locales v${EXT_VERSION}. Activa "Permitir scripts de usuario" para auto-actualizar desde GitHub.`,
            '',
            UPDATE_NOTES
        );
    } else {
        mostrarEstado(
            `Usando módulos locales v${EXT_VERSION}. Pulsa el botón para traer la última versión de GitHub.`,
            '',
            UPDATE_NOTES
        );
    }
}

chrome.runtime.sendMessage({ action: 'SUPRATUBE_GET_STATUS' }, respuesta => {
    if (chrome.runtime.lastError) {
        mostrarEstado(`Usando versión local v${EXT_VERSION}`, '', UPDATE_NOTES);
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
                `¡Actualizado! #${c.shaCorto} · ${c.actualizadoEn}${extraTabs}`,
                'ok',
                normalizarNotasPopup(c)
            );
        } else {
            mostrarEstado(
                `Descargado #${c.shaCorto}, pero falta activar "Permitir scripts de usuario" en los detalles de la extensión.`,
                'error',
                normalizarNotasPopup(c)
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
