import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ORDEN_MODULOS, pickBestAsrEngineForLang } from '../modules/config.js';
import { compileBundle } from '../tools/build-bundle.mjs';

test('manifest.json is valid MV3 with crystal icons, userScripts, and required host permissions', () => {
    const manifest = JSON.parse(fs.readFileSync(path.resolve('manifest.json'), 'utf8'));
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.icons['128'], 'icons/icon-128.png');
    assert.equal(manifest.action.default_icon, 'icons/icon-128.png');
    assert.ok(manifest.permissions.includes('userScripts'));
    assert.ok(manifest.permissions.includes('storage'));
    assert.ok(manifest.permissions.includes('scripting'));
    assert.ok(manifest.permissions.includes('offscreen'));
    assert.ok(manifest.permissions.includes('alarms'));
    assert.ok(manifest.host_permissions.includes('https://sponsor.ajay.app/*'));
    assert.ok(manifest.host_permissions.includes('https://dearrow-thumb.ajay.app/*'));
    assert.ok(manifest.host_permissions.includes('https://raw.githubusercontent.com/*'));
    assert.ok(manifest.host_permissions.includes('https://ipapi.co/*'));
    assert.ok(manifest.host_permissions.includes('https://translate.googleapis.com/*'));
    assert.ok(manifest.host_permissions.includes('https://clients5.google.com/*'));
    assert.ok(manifest.host_permissions.includes('https://huggingface.co/*'));
    assert.ok(manifest.host_permissions.includes('https://*.hf.co/*'));
    assert.ok(manifest.host_permissions.includes('https://*.googlevideo.com/*'));
    assert.match(String(manifest.content_security_policy?.extension_pages || ''), /wasm-unsafe-eval/);
    for (const rel of [
        'icons/icon-16.png',
        'icons/icon-48.png',
        'icons/icon-128.png',
        'icons/icon-16-off.png',
        'icons/icon-48-off.png',
        'icons/icon-128-off.png',
        'background.js',
        'content.js',
        'page-hook.js',
        'popup.html',
        'popup.js',
        'offscreen.html',
        'offscreen.bundle.js',
        'worker.bundle.js',
        'vendor/ort-wasm-simd-threaded.asyncify.mjs',
        'vendor/ort-wasm-simd-threaded.asyncify.wasm'
    ]) {
        assert.equal(fs.existsSync(path.resolve(rel)), true, `${rel} must exist`);
    }
});

test('background.js targets tivp/supratube, keeps ORDEN_MODULOS parity, and compiles identical bundle', async () => {
    const bg = fs.readFileSync(path.resolve('background.js'), 'utf8');
    assert.match(bg, /repos\/tivp\/supratube\/commits\/main/);
    assert.match(bg, /construirImageDataIcono/);
    assert.match(bg, /raw\.githubusercontent\.com\/tivp\/supratube\/main/);
    for (const mod of ORDEN_MODULOS) {
        assert.ok(bg.includes(`'${mod}'`), `background.js must include ${mod}`);
    }
    assert.doesNotThrow(() => new vm.Script(bg, { filename: 'background.js' }));
    const pageHook = fs.readFileSync(path.resolve('page-hook.js'), 'utf8');
    assert.doesNotThrow(() => new vm.Script(pageHook, { filename: 'page-hook.js' }));
    assert.match(pageHook, /supratube_ad_skip_enabled/);
    assert.match(pageHook, /supratube_yt_optimizer_enabled/);
    assert.match(pageHook, /__supratubeFastCodecGuard/);
    assert.match(pageHook, /__supratubeTelemetrySilencer/);
    assert.equal(pageHook.includes('__supratubeBlankIframeCleaner'), false);
    assert.equal(pageHook.includes('Promise.prototype.then'), false);
    assert.equal(pageHook.includes('new Proxy(NativeRequest'), false);
    assert.equal(pageHook.includes('web_streaming_watch'), false);
    assert.equal(pageHook.includes('web_enable_ab_rsp_cl'), false);
    assert.match(pageHook, /youThereRenderer/);
    assert.match(pageHook, /supratube_enabled/);
    assert.match(pageHook, /isMasterEnabled/);
    assert.equal(pageHook.includes('usePatchedLifecycles'), false);
    assert.equal(pageHook.includes('__supratubeResourceLockFix'), false);
    assert.equal(pageHook.includes('__supratubeSwNeutralized'), false);
    assert.equal(pageHook.includes('__supratubeComputedStyleCache'), false);
    assert.equal(pageHook.includes('__supratubeIdleDefer'), false);
    assert.equal(pageHook.includes('new Proxy(window.Array.prototype.push'), false);
    assert.equal(pageHook.includes('new Proxy(window.Map.prototype.has'), false);
    assert.equal(pageHook.includes('youtube-nocookie.com/embed'), false);
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.resolve('content.js'), 'utf8'), { filename: 'content.js' }));

    let unregistered = 0;
    const staleCache = {
        sha: 'oldsha',
        extVersion: '1.0.3',
        modulos: { 'config.js': '', 'main.js': '' },
        codigoCompilado: '(() => {})()'
    };
    const sandbox = {
        chrome: {
            runtime: {
                id: 'test-ext',
                getManifest: () => ({ version: '1.0.67' }),
                onInstalled: { addListener() {} },
                onStartup: { addListener() {} },
                onMessage: { addListener() {} }
            },
            storage: {
                local: {
                    get: async () => ({ supratube_github_cache: staleCache }),
                    set: async () => {},
                    remove: async () => {}
                }
            },
            userScripts: {
                register: async () => {},
                unregister: async () => { unregistered++; },
                getScripts: async () => [{ id: 'supratube-github-bundle' }]
            }
        },
        fetch: async () => ({ ok: false, status: 500 }),
        Map,
        Promise,
        Date,
        AbortController,
        setTimeout,
        clearTimeout
    };
    vm.runInNewContext(bg, sandbox, { filename: 'background.js' });
    const modMap = {};
    for (const mod of ORDEN_MODULOS) {
        modMap[mod] = fs.readFileSync(path.resolve('modules', mod), 'utf8');
    }
    assert.equal(sandbox.compilarBundleDesdeModulos(modMap), compileBundle(modMap));
    assert.equal(sandbox.esCacheValido(staleCache), false);
    const cacheCheck = await sandbox.asegurarUserScriptDesdeCache();
    assert.equal(cacheCheck.activo, false);
    assert.ok(unregistered >= 1);
    const parsedMods = sandbox.parseOrdenModulosDesdeConfig(modMap['config.js']);
    assert.deepEqual(Array.from(parsedMods), Array.from(ORDEN_MODULOS));
    const parsedNotes = sandbox.parseNotasDesdeConfig(modMap['config.js']);
    assert.ok(Array.isArray(parsedNotes) && parsedNotes.length >= 2);
    const notasTotalLen = parsedNotes.map(n => `- ${n}`).join('\n').length;
    assert.ok(notasTotalLen <= 200, `UPDATE_NOTES excede 200 caracteres (${notasTotalLen})`);
    const clippedNotes = sandbox.extraerNotasActualizacion('', '- Uno corto\n- ' + 'X'.repeat(210));
    assert.ok(clippedNotes.length === 1 && clippedNotes[0] === 'Uno corto');

    let syncCalls = 0;
    const storeData = {
        supratube_last_sync_check: Date.now() - (20 * 60 * 1000),
        supratube_github_cache: {
            extVersion: '1.0.67',
            sha: 'sha_old',
            modulos: modMap,
            codigoCompilado: compileBundle(modMap)
        }
    };
    const autoSandbox = {
        chrome: {
            runtime: {
                id: 'test-ext',
                getManifest: () => ({ version: '1.0.67' }),
                onInstalled: { addListener() {} },
                onStartup: { addListener() {} },
                onMessage: { addListener() {} }
            },
            storage: {
                local: {
                    get: async keys => {
                        const out = {};
                        const arr = Array.isArray(keys) ? keys : [keys];
                        for (const k of arr) out[k] = storeData[k];
                        return out;
                    },
                    set: async obj => Object.assign(storeData, obj),
                    remove: async k => { delete storeData[k]; }
                }
            },
            tabs: { query: async () => [] },
            userScripts: {
                register: async () => { syncCalls++; },
                unregister: async () => {},
                getScripts: async () => [{ id: 'supratube-github-bundle' }]
            }
        },
        fetch: async url => {
            if (url.includes('/commits/main')) {
                return { ok: true, json: async () => ({ sha: 'sha_new', commit: { message: 'fix: update' } }) };
            }
            const name = url.split('/modules/')[1]?.split('?')[0];
            if (name && modMap[name] !== undefined) {
                return { ok: true, text: async () => modMap[name] };
            }
            return { ok: false, status: 404 };
        },
        Map,
        Promise,
        Date,
        AbortController,
        setTimeout,
        clearTimeout
    };
    vm.runInNewContext(bg, autoSandbox, { filename: 'background.js' });
    const updated = await autoSandbox.verificarActualizacionAutomaticaEnFondo();
    assert.equal(updated, true);
    assert.equal(syncCalls, 1);
    assert.equal(storeData.supratube_github_cache.sha, 'sha_new');
    const skippedCooldown = await autoSandbox.verificarActualizacionAutomaticaEnFondo();
    assert.equal(skippedCooldown, false);
});

test('actualizarScriptsDesdeGithub hot-reinitializes modern tabs, reloads legacy pre-teardown tabs, and repairs missing content bridge', async () => {
    const bg = fs.readFileSync(path.resolve('background.js'), 'utf8');
    const modMap = {};
    for (const mod of ORDEN_MODULOS) {
        modMap[mod] = fs.readFileSync(path.resolve('modules', mod), 'utf8');
    }

    const reloadedTabs = [];
    const scriptedInjections = [];
    const executedCodes = [];
    const fetchedUrls = [];
    let modernTeardownCount = 0;

    // Tab 1: Modern tab (>= v1.0.10) with dead content bridge -> repairs bridge + runs with __supratubeForceReinit
    // Tab 2: Legacy tab (<= v1.0.9) without __supratubeTeardown -> reloads tab cleanly
    const tabStates = {
        101: { executed: true, hasTeardown: true, aliveBridge: false },
        202: { executed: true, hasTeardown: false, aliveBridge: true }
    };

    const storeData = {};
    const sandbox = {
        chrome: {
            runtime: {
                id: 'test-ext',
                getManifest: () => ({ version: '1.0.67' }),
                onInstalled: { addListener() {} },
                onStartup: { addListener() {} },
                onMessage: { addListener() {} }
            },
            storage: {
                local: {
                    get: async () => storeData,
                    set: async obj => Object.assign(storeData, obj),
                    remove: async () => {}
                }
            },
            tabs: {
                query: async () => [
                    { id: 101, url: 'https://www.youtube.com/watch?v=t86sKsR4pnk' },
                    { id: 202, url: 'https://www.youtube.com/watch?v=abc123def45' }
                ],
                sendMessage: async (tabId, msg) => {
                    if (msg?.action === 'SUPRATUBE_PING' && !tabStates[tabId].aliveBridge) {
                        throw new Error('Could not establish connection. Receiving end does not exist.');
                    }
                    return { ok: true };
                },
                reload: async tabId => { reloadedTabs.push(tabId); }
            },
            scripting: {
                executeScript: async opts => {
                    const tabId = opts?.target?.tabId;
                    if (opts?.files) {
                        scriptedInjections.push({ tabId, world: opts.world || 'ISOLATED', files: opts.files });
                        if (opts.files.includes('content.js')) tabStates[tabId].aliveBridge = true;
                        return [{ result: true }];
                    }
                    if (typeof opts?.func === 'function') {
                        const st = tabStates[tabId];
                        return [{ result: { executed: st.executed, hasTeardown: st.hasTeardown } }];
                    }
                    return [{ result: false }];
                }
            },
            userScripts: {
                register: async () => {},
                unregister: async () => {},
                getScripts: async () => [],
                execute: async opts => {
                    const tabId = opts?.target?.tabId;
                    const code = opts?.js?.[0]?.code || '';
                    executedCodes.push({ tabId, code });
                    // Simulate running inside the tab window using tabStates
                    const tabWin = {
                        __supratubeEjecutado: tabStates[tabId].executed,
                        __supratubeTeardown: tabStates[tabId].hasTeardown ? () => {
                            modernTeardownCount++;
                            tabWin.__supratubeEjecutado = false;
                        } : undefined
                    };
                    const noop = () => {};
                    const fakeEl = { dataset: {}, appendChild: noop, querySelector: () => null, querySelectorAll: () => [], remove: noop };
                    const fakeDoc = {
                        readyState: 'loading',
                        documentElement: fakeEl,
                        head: fakeEl,
                        body: fakeEl,
                        cookie: '',
                        addEventListener: noop,
                        removeEventListener: noop,
                        getElementById: () => null,
                        querySelector: () => null,
                        querySelectorAll: () => [],
                        createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop })
                    };
                    Object.assign(tabWin, {
                        location: { href: 'https://www.youtube.com/watch?v=t86sKsR4pnk', pathname: '/watch', search: '?v=t86sKsR4pnk' },
                        navigator: { language: 'es-419' },
                        fetch: async () => ({ ok: true, json: async () => ({}), text: async () => '' }),
                        Response: function() {},
                        XMLHttpRequest: { prototype: {} },
                        document: fakeDoc,
                        addEventListener: noop,
                        removeEventListener: noop,
                        setTimeout: () => 1,
                        clearTimeout: noop,
                        setInterval: () => 1,
                        clearInterval: noop,
                        URL
                    });
                    vm.runInNewContext(code, {
                        window: tabWin,
                        document: fakeDoc,
                        navigator: tabWin.navigator,
                        location: tabWin.location,
                        fetch: tabWin.fetch,
                        XMLHttpRequest: tabWin.XMLHttpRequest,
                        Response: tabWin.Response,
                        Event: class {},
                        CustomEvent: class {},
                        AbortController,
                        MutationObserver: class { observe() {} disconnect() {} },
                        setTimeout: tabWin.setTimeout,
                        clearTimeout: tabWin.clearTimeout,
                        setInterval: tabWin.setInterval,
                        clearInterval: tabWin.clearInterval,
                        URL
                    });
                    tabStates[tabId].executed = tabWin.__supratubeEjecutado;
                }
            }
        },
        fetch: async url => {
            fetchedUrls.push(url);
            if (url.includes('/commits/main')) {
                return { ok: true, json: async () => ({ sha: 'sha_new', commit: { message: 'fix: hot reinit' } }) };
            }
            const name = url.split('/modules/')[1]?.split('?')[0];
            if (name && modMap[name] !== undefined) {
                return { ok: true, text: async () => modMap[name] };
            }
            return { ok: false, status: 404 };
        },
        Map,
        Promise,
        Date,
        AbortController,
        setTimeout,
        clearTimeout
    };

    vm.runInNewContext(bg, sandbox, { filename: 'background.js' });
    const result = await sandbox.actualizarScriptsDesdeGithub();
    assert.equal(result.ok, true);
    assert.equal(result.pestanasActualizadas, 2);
    assert.ok(fetchedUrls.some(u => u.includes('/sha_new/modules/config.js')));

    // Dead bridge on tab 101 must have been repaired by re-injecting page-hook.js + content.js
    assert.ok(scriptedInjections.some(s => s.tabId === 101 && s.files.includes('content.js')));
    assert.ok(scriptedInjections.some(s => s.tabId === 101 && s.files.includes('page-hook.js')));

    // Modern tab 101 must be torn down and re-executed in-place without reloading
    assert.equal(modernTeardownCount, 1);
    assert.equal(executedCodes.some(e => e.tabId === 101), true);
    assert.equal(reloadedTabs.includes(101), false);

    // Legacy tab 202 (without __supratubeTeardown) only reloads on explicit manual update (recargarLegado: true)
    assert.deepEqual(reloadedTabs, []);

    const manualRes = await sandbox.actualizarScriptsDesdeGithub({ recargarLegado: true });
    assert.equal(manualRes.ok, true);
    assert.deepEqual(reloadedTabs, [202]);

    // Older remote version (1.0.9 < local 1.0.10) must NOT downgrade local extension or register stale userScript
    let unregisteredDowngrade = 0;
    let downgradeRegistered = 0;
    const oldStoreData = {};
    const oldRemoteSandbox = {
        ...sandbox,
        chrome: {
            ...sandbox.chrome,
            storage: {
                local: {
                    get: async () => oldStoreData,
                    set: async obj => Object.assign(oldStoreData, obj),
                    remove: async k => { delete oldStoreData[k]; }
                }
            },
            userScripts: {
                register: async () => { downgradeRegistered++; },
                unregister: async () => { unregisteredDowngrade++; },
                getScripts: async () => [],
                execute: async () => {}
            }
        },
        fetch: async url => {
            fetchedUrls.push(url);
            if (url.includes('/commits/main')) {
                return { ok: true, json: async () => ({ sha: 'sha_old_109', commit: { message: 'v1.0.9' } }) };
            }
            if (url.includes('/modules/config.js')) {
                return { ok: true, text: async () => modMap['config.js'].replace("version: '1.0.80'", "version: '1.0.9'") };
            }
            return { ok: false, status: 500 };
        }
    };
    vm.runInNewContext(bg, oldRemoteSandbox, { filename: 'background.js' });
    const dgRes = await oldRemoteSandbox.actualizarScriptsDesdeGithub({ recargarLegado: true });
    assert.equal(dgRes.ok, true);
    assert.equal(dgRes.localVigente, true);
    assert.equal(downgradeRegistered, 0);
    assert.ok(unregisteredDowngrade >= 1);

    // HTTP 403 rate limit from api.github.com must fall back seamlessly to raw.githubusercontent.com/main
    const rateLimitedUrls = [];
    const rateLimitedStore = {};
    const rateLimitedSandbox = {
        ...sandbox,
        chrome: {
            ...sandbox.chrome,
            storage: {
                local: {
                    get: async () => rateLimitedStore,
                    set: async obj => Object.assign(rateLimitedStore, obj),
                    remove: async k => { delete rateLimitedStore[k]; }
                }
            },
            userScripts: {
                register: async () => {},
                unregister: async () => {},
                getScripts: async () => [],
                execute: async () => {}
            }
        },
        fetch: async url => {
            rateLimitedUrls.push(url);
            if (url.includes('/commits/main')) {
                return { ok: false, status: 403, json: async () => ({ message: 'rate limit exceeded' }) };
            }
            const name = url.split('/modules/')[1]?.split('?')[0];
            if (name && modMap[name] !== undefined) {
                return { ok: true, text: async () => modMap[name] };
            }
            return { ok: false, status: 404 };
        }
    };
    vm.runInNewContext(bg, rateLimitedSandbox, { filename: 'background.js' });
    const rlRes = await rateLimitedSandbox.actualizarScriptsDesdeGithub();
    assert.equal(rlRes.ok, true);
    assert.equal(rlRes.cache?.shaCorto, 'v1.0.80');
    assert.ok(Array.isArray(rlRes.cache?.notasActualizacion) && rlRes.cache.notasActualizacion.length > 0);
    assert.ok(rateLimitedUrls.some(u => u.includes('raw.githubusercontent.com/tivp/supratube/main/modules/config.js')));
});

test('SupraTube branding, simple humane copy, and transparent credits stay consistent across manifest, popup, and README', () => {
    const manifest = JSON.parse(fs.readFileSync(path.resolve('manifest.json'), 'utf8'));
    const popupHtml = fs.readFileSync(path.resolve('popup.html'), 'utf8');
    const popupJs = fs.readFileSync(path.resolve('popup.js'), 'utf8');
    const readme = fs.readFileSync(path.resolve('README.md'), 'utf8');

    assert.equal(manifest.name, 'SupraTube');
    assert.equal(manifest.action.default_title, 'SupraTube');
    assert.doesNotMatch(manifest.name, /maximus/i);
    assert.match(manifest.description, /vanilla/i);

    assert.match(popupHtml, /<title>SupraTube<\/title>/);
    assert.match(popupHtml, /<div class="titulo">SupraTube<\/div>/);
    assert.match(popupHtml, /data-setting="adSkip"/);
    assert.match(popupHtml, /data-setting="ytOptimizer"/);
    assert.match(popupHtml, /data-setting="dearrowThumbnails"/);
    assert.match(popupHtml, /data-setting="dearrowShiftPeek"/);
    assert.match(popupHtml, /id="fila-dearrow-shift-peek"/);
    assert.match(popupHtml, /Ver originales con Ctrl \+ Q/);
    assert.match(popupHtml, /data-setting="dearrowSimpleFallback"/);
    assert.match(popupHtml, /id="fila-dearrow-simple-fallback"/);
    assert.match(popupHtml, /Miniatura simple en caso de no conseguir DeArrow/);
    assert.match(popupHtml, /<div class="toggle-group">[\s\S]*data-setting="dearrowThumbnails"[\s\S]*data-setting="dearrowShiftPeek"[\s\S]*data-setting="dearrowSimpleFallback"[\s\S]*<\/div>/);
    assert.match(popupJs, /syncDearrowControls/);
    assert.doesNotMatch(popupHtml, /data-setting="shortsBoost"/);
    assert.doesNotMatch(popupHtml, /data-setting="watchBoost"/);
    assert.doesNotMatch(popupHtml, /data-setting="platformLite"/);
    assert.doesNotMatch(popupHtml, /Maximus Motor/i);
    assert.doesNotMatch(popupHtml, /pie-creditos|Asistido por Gemini/i);
    assert.match(popupHtml, /data-engine-picker="asrEngine"/);
    assert.match(popupHtml, /<select[^>]*data-setting="asrEngine"[^>]*>/);
    const engineSelectMatch = popupHtml.match(/<select[^>]*data-setting="asrEngine"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(engineSelectMatch);
    const engineOptions = [...engineSelectMatch[1].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)];
    assert.ok(engineOptions.length >= 8, 'asrEngine combolist must offer Automático plus at least 7 transcription models');
    assert.equal(engineOptions.length, 9);
    assert.deepEqual(
        engineOptions.map(m => m[1]),
        ['auto', 'turbo', 'large-v3', 'medium', 'large-v2', 'small', 'base', 'tiny', 'parakeet']
    );
    assert.equal(engineOptions[0][2], 'Automático');
    for (const [, optVal, optText] of engineOptions.slice(1)) {
        assert.match(optText, /\(\d,\d{2}\/10\)$/, `${optVal} option should show score`);
    }
    assert.match(popupJs, /CROWN_SVG\s*=\s*'<svg/);
    assert.match(popupJs, /initEnginePicker/);
    assert.doesNotMatch(popupJs, /\u{1F451}/u, 'Crown icon must be custom SVG, not emoji');
    assert.equal(pickBestAsrEngineForLang('es'), 'turbo');
    assert.equal(pickBestAsrEngineForLang('en'), 'large-v3');
    assert.equal(pickBestAsrEngineForLang('ru'), 'turbo');
    assert.equal(pickBestAsrEngineForLang('zh'), 'large-v3');
    assert.equal(pickBestAsrEngineForLang('ja'), 'medium');
    assert.equal(pickBestAsrEngineForLang('fr'), 'turbo');
    assert.doesNotMatch(popupHtml, /\(10\/10\)/);
    assert.doesNotMatch(popupHtml, /sherpa/i);
    assert.doesNotMatch(popupHtml, /<option value="whisper">/);
    assert.match(popupHtml, /<select[^>]*data-setting="aiAudioLang"[^>]*>/);
    const langSelectMatch = popupHtml.match(/<select[^>]*data-setting="aiAudioLang"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(langSelectMatch);
    const langOptions = [...langSelectMatch[1].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)]
        .map(m => [m[1], m[2]]);
    assert.deepEqual(langOptions, [
        ['auto', 'Automático'],
        ['es', 'Español'],
        ['en', 'Inglés'],
        ['ru', 'Ruso'],
        ['zh', 'Chino'],
        ['ja', 'Japonés']
    ]);
    assert.doesNotMatch(popupHtml, /moonshine/i);
    assert.doesNotMatch(popupHtml, /<img[^>]+icon-48\.png/i, 'popup must not render ruby icon');
    assert.match(popupHtml, /body\s*\{[^}]*padding:\s*10px;/s);
    assert.match(popupHtml, /\.popup-shell\s*\{[^}]*border:\s*1px solid #181a1c;[^}]*border-radius:\s*10px;/s);
    assert.match(popupHtml, /id="btn-tema-popup"/);
    assert.match(popupHtml, /id="btn-power-supratube"/);
    assert.match(popupHtml, /role="switch"/);
    assert.match(popupHtml, /class="power-thumb"/);
    assert.match(popupHtml, /class="power-label"/);
    assert.match(popupHtml, /\.popup-main\s*\{[^}]*display:\s*flex;/s);
    assert.match(popupHtml, /\.power-bar\s*\{[^}]*border-right:\s*1px solid #35383d;/s);
    assert.doesNotMatch(popupHtml, /power-status-label/);
    assert.doesNotMatch(popupHtml, /position:\s*sticky/);
    assert.match(popupHtml, /\.power-thumb\s*\{[^}]*background:\s*#2b6cb0;/s);
    assert.match(popupHtml, /\.power-label::before\s*\{\s*content:\s*"Activo";/s);
    assert.match(popupHtml, /body\.supratube-off\s+\.power-label::before\s*\{\s*content:\s*"Pausado";/s);
    assert.match(popupJs, /SUPRATUBE_SET_ENABLED/);
    assert.match(popupJs, /supratube-off/);
    assert.match(popupJs, /aplicarIconoToolbarPopup/);
    assert.match(popupJs, /chrome\.action\?\.setIcon|chrome\.action\.setIcon/);
    assert.match(popupHtml, /class="icono-sol"/);
    assert.match(popupHtml, /class="icono-luna"/);
    assert.match(popupHtml, /\.btn-tema\s+\.icono-luna\s*\{[^}]*display:\s*none;/s);
    assert.match(popupHtml, /body\.tema-dia\s+\.btn-tema\s+\.icono-sol\s*\{[^}]*display:\s*none;/s);
    assert.match(popupHtml, /body\.tema-dia\s*\{[^}]*color-scheme:\s*light;/s);
    assert.match(popupHtml, /body\.tema-dia\s+\.toggle-row\s+input\[type="checkbox"\]\s*\{\s*accent-color:\s*#0d8267;/s);
    assert.doesNotMatch(popupHtml, /input\[type="checkbox"\]\s*\{[^}]*appearance:\s*none;/s);
    assert.match(popupJs, /POPUP_THEME_KEY/);
    assert.match(popupJs, /tema-dia/);
    assert.match(popupJs, /iconoSol\.style\.display/);
    assert.match(popupJs, /iconoLuna\.style\.display/);
    assert.match(popupHtml, /<input type="checkbox" data-setting="thumbnailDownload"/);
    assert.match(popupHtml, /Descargar subtítulos IA \(menú 3 puntos\)/);
    assert.match(popupHtml, /Ver miniatura HD \(menú 3 puntos\)/);
    assert.match(popupHtml, /\.btn-tema\s*\{[^}]*color:\s*#f3f4f6;/s);
    assert.match(popupHtml, /\.btn-tema:hover\s*\{[^}]*color:\s*#fbbf24;/s);
    assert.match(popupHtml, /body\.tema-dia\s+\.btn-tema:hover\s*\{[^}]*background:\s*#232527;[^}]*color:\s*#f8fafc;/s);
    assert.match(popupHtml, /<a class="repo-link"[^>]*>\s*github\.com\/tivp\/supratube\s*<\/a>/);
    assert.doesNotMatch(popupHtml, /Scripts citados y fuentes/);
    assert.match(popupHtml, /\.toggle-row\s*\{[^}]*background:\s*transparent;[^}]*border:\s*none;[^}]*border-bottom:\s*1px solid #3a3f46;/s);
    assert.match(popupHtml, /data-lang-picker="aiAudioLang"/);
    assert.match(popupHtml, /data-lang-picker="aiTranslateLang"/);
    assert.match(popupJs, /LANG_ICON_SVGS/);
    assert.match(popupJs, /initLangPickers/);
    assert.match(popupJs, /auto:\s*'<svg[^>]*stroke="currentColor"/);
    assert.match(popupJs, /es:\s*'<svg/);
    assert.match(popupJs, /en:\s*'<svg/);
    assert.match(popupJs, /ru:\s*'<svg/);
    assert.match(popupJs, /zh:\s*'<svg/);
    assert.match(popupJs, /ja:\s*'<svg/);
    assert.doesNotMatch(popupJs, /[\u{1F30D}-\u{1F310}\u{1F3F4}]/u, 'Language icons must use custom SVGs, not emojis');
    assert.doesNotMatch(popupHtml, /class="nota"|Moddea solo lo injusto/i);
    assert.match(popupHtml, /\.toggle-group\s*\{[^}]*border-bottom:\s*1px solid #3a3f46;/s);
    assert.match(popupHtml, /\.toggle-group:hover\s*\{/s);
    assert.match(popupHtml, /\.toggle-group\s+\.toggle-row\s*\{[^}]*border-bottom:\s*none;/s);
    assert.match(popupHtml, /<div class="toggle-group">[\s\S]*data-setting="aiTranslate"[\s\S]*data-setting="aiTranslateLang"[\s\S]*<\/div>\s*<label class="toggle-row">\s*<span>Botones IA/s);
    assert.match(popupHtml, /\.controles\s*\{[^}]*margin:\s*2px 0 0;/s);
    assert.match(popupHtml, /\.actualizacion-box\s*\{[^}]*margin-top:\s*0;[^}]*gap:\s*10px;/s);
    assert.match(popupHtml, /\.estado-notas\s*\{/);
    assert.match(popupJs, /normalizarNotasPopup/);
    const cfgSrc = fs.readFileSync(path.resolve('modules/config.js'), 'utf8');
    assert.match(cfgSrc, /INSTRUCCI[ÓO]N PARA IA/);
    assert.match(cfgSrc, /export const UPDATE_NOTES\s*=/);
    assert.match(popupHtml, /data-setting="adSkip"/);
    assert.match(popupHtml, /data-setting="ytOptimizer"/);
    assert.doesNotMatch(popupHtml, /data-setting="antiAdblock"/);
    assert.match(popupHtml, /<input type="checkbox" data-setting="aiTranslate"/);
    assert.match(popupHtml, /<select[^>]*data-setting="aiTranslateLang"[^>]*>/);
    const transLangSelectMatch = popupHtml.match(/<select[^>]*data-setting="aiTranslateLang"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(transLangSelectMatch);
    const transLangOptions = [...transLangSelectMatch[1].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)]
        .map(m => [m[1], m[2]]);
    assert.deepEqual(transLangOptions, [
        ['auto', 'Automático'],
        ['es', 'Español'],
        ['ru', 'Ruso'],
        ['en', 'Inglés'],
        ['zh', 'Chino'],
        ['ja', 'Japonés']
    ]);
    assert.match(popupHtml, /class="popup-shell"/);
    assert.match(popupHtml, /id="pruebas-modelo-box"/);
    assert.match(popupHtml, /Pruebas que dan nota al modelo/);
    assert.match(popupHtml, /https:\/\/www\.youtube\.com\/watch\?v=q6fgVVmdpgY/);
    assert.match(popupHtml, /\/q6fgVVmdpgY<\/a> de MrBeast/);
    assert.match(popupHtml, /La transcripción en español contra la transcripción IA/);
    assert.match(popupHtml, /La transcripción en inglés contra la transcripción IA/);
    assert.match(popupHtml, /La transcripción en ruso contra la transcripción IA/);
    assert.match(popupHtml, /La transcripción en chino contra la transcripción IA/);
    assert.match(popupHtml, /La transcripción en japonés contra la transcripción IA/);
    assert.match(popupJs, /MODEL_BENCH_SCORES/);
    assert.match(popupJs, /turbo:/);
    assert.match(popupJs, /'large-v3':/);
    assert.match(popupJs, /medium:/);
    assert.match(popupJs, /'large-v2':/);
    assert.match(popupJs, /small:/);
    assert.match(popupJs, /base:/);
    assert.match(popupJs, /tiny:/);
    assert.match(popupJs, /parakeet:/);
    assert.equal(fs.existsSync(path.resolve('vendor/silero_vad.onnx')), true);
    assert.ok(manifest.host_permissions.includes('https://api.mymemory.translated.net/*'));

    assert.match(readme, /^\s*#\s+SupraTube/m);
    assert.match(readme, /^##\s+Qué es lo que tiene/m);
    assert.match(readme, /^##\s+De dónde salió cada cosa/m);
    assert.match(readme, /^##\s+Descargo de responsabilidad/m);
    assert.match(readme, /^##\s+Cómo instalar la extensión en navegadores Chromium/m);

    assert.doesNotMatch(readme, /—/, 'README debe evitar rayas editoriales típicas de texto IA');
    assert.doesNotMatch(readme, /^\s*(?:\d+\.|-)\s+\*\*[^*]+:\*\*/m, 'README debe evitar listas verticales repetitivas con negrita + dos puntos');

    const introSection = readme.match(/<\/div>\r?\n+([\s\S]*?)\r?\n+(?:---\r?\n+)?##\s+Qué es lo que tiene/m);
    assert.ok(introSection, 'README debe tener párrafo introductorio tras cabecera de SupraTube');
    const introText = introSection[1].trim();
    assert.ok(introText.length > 0 && introText.length <= 300, `Intro debe tener <= 300 caracteres (tiene ${introText.length})`);

    const featuresSection = readme.match(/^##\s+Qué es lo que tiene\r?\n+([\s\S]*?)\r?\n+(?:---\r?\n+)?##\s+De dónde salió cada cosa/m);
    assert.ok(featuresSection, 'README debe tener sección ## Qué es lo que tiene');
    const featureRows = featuresSection[1]
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => /^\|\s*\d+\s*\|/.test(l));
    assert.ok(featureRows.length >= 9, `Debe listar al menos 9 funciones en tabla Markdown (tiene ${featureRows.length})`);
    for (const row of featureRows) {
        const cols = row.split('|').slice(1, -1).map(c => c.trim());
        assert.ok(cols.length >= 3, `Fila debe tener 3 columnas: ${row}`);
        assert.ok(row.length <= 150, `Fila de función supera 150 caracteres (${row.length}): ${row}`);
        assert.ok(cols[2].length <= 150, `Descripción supera 150 caracteres (${cols[2].length}): ${cols[2]}`);
    }

    const disclaimerSection = readme.match(/^##\s+Descargo de responsabilidad\r?\n+([\s\S]*?)\r?\n+(?:---\r?\n+)?##\s+Cómo instalar la extensión en navegadores Chromium/m);
    assert.ok(disclaimerSection, 'README debe tener sección ## Descargo de responsabilidad');
    const disclaimerParagraphs = disclaimerSection[1]
        .split(/\r?\n\s*\r?\n/)
        .map(p => p.replace(/^>\s*\[![A-Z]+\]\r?\n?/gm, '').replace(/^>\s?/gm, '').trim())
        .filter(Boolean);
    assert.ok(disclaimerParagraphs.length >= 4, `Descargo debe tener al menos 4 temas (tiene ${disclaimerParagraphs.length})`);
    for (const p of disclaimerParagraphs) {
        assert.ok(p.length < 150, `Tema de descargo debe tener < 150 caracteres (${p.length}): ${p}`);
    }

    const licenseText = fs.readFileSync(path.resolve('LICENSE'), 'utf8');
    assert.match(licenseText, /NO COMERCIAL/i);
    assert.match(licenseText, /SIN DERIVADOS/i);
    assert.match(licenseText, /MIT/i);
    assert.match(licenseText, /Apache-2\.0/i);

    assert.match(readme, /Gemini 4 Hydrogen Extra en Antigravity/i);
    assert.match(readme, /greasyfork\.org\/en\/scripts\/561432/);
    assert.match(readme, /greasyfork\.org\/scripts\/508784/);
    assert.match(readme, /greasyfork\.org\/scripts\/537017/);
});

test('background.js retries transient offscreen startup connection errors and exposes swVersion', async () => {
    const bg = fs.readFileSync(path.resolve('background.js'), 'utf8');
    let msgListener = null;
    let sendAttempts = 0;
    let initPayload = null;
    const preemptedTabs = [];
    const sandbox = {
        chrome: {
            runtime: {
                id: 'ext_test',
                getManifest: () => ({ version: '1.0.67' }),
                onInstalled: { addListener() {} },
                onStartup: { addListener() {} },
                onMessage: { addListener: fn => { msgListener = fn; } },
                getContexts: async () => [],
                sendMessage: async payload => {
                    if (payload?.target === 'offscreen' && payload?.type === 'INIT') {
                        sendAttempts++;
                        initPayload = payload;
                        if (sendAttempts < 3) {
                            throw new Error('Could not establish connection. Receiving end does not exist.');
                        }
                        return { ok: true };
                    }
                    return { ok: true };
                }
            },
            offscreen: { createDocument: async () => {} },
            tabs: {
                onRemoved: { addListener() {} },
                query: async () => [],
                sendMessage: async (tabId, payload) => {
                    if (payload?.payload?.kind === 'preempted') preemptedTabs.push({ tabId, payload });
                }
            },
            storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
            scripting: { executeScript: async () => [] },
            userScripts: { register: async () => {}, unregister: async () => {}, getScripts: async () => [], execute: async () => {} }
        },
        fetch: async () => ({ ok: false, status: 500 }),
        AbortController,
        setTimeout,
        clearTimeout,
        URLSearchParams
    };
    vm.runInNewContext(bg, sandbox, { filename: 'background.js' });

    const startRes = await new Promise(resolve => {
        msgListener({ action: 'SUPRATUBE_WHISPER_START', videoId: 'fEt2anArPb4', targetLang: '-es', asrEngine: 'whisper', aiAudioLang: 'es', manualForce: true }, { tab: { id: 9 } }, resolve);
    });
    assert.equal(startRes?.ok, true);
    assert.equal(sendAttempts, 3);
    assert.equal(initPayload?.asrEngine, 'whisper');
    assert.equal(initPayload?.aiAudioLang, 'es');

    const statusRes = await new Promise(resolve => {
        msgListener({ action: 'SUPRATUBE_GET_STATUS' }, {}, resolve);
    });
    assert.equal(statusRes?.ok, true);
    assert.equal(statusRes?.swVersion, '1.0.67');

    // Silent background pretranscribe from Tab B must NOT preempt manual foreground session on Tab 9:
    const bgRes = await new Promise(resolve => {
        msgListener({ action: 'SUPRATUBE_WHISPER_START', videoId: 'bgOtherVid1', targetLang: '-es', asrEngine: 'large-v3', aiAudioLang: 'auto', manualForce: false, silentBackground: true }, { tab: { id: 12 } }, resolve);
    });
    assert.equal(bgRes?.ok, false);
    assert.equal(bgRes?.error, 'foreground_active');
    assert.equal(preemptedTabs.length, 0);
    assert.equal(sendAttempts, 3);
});

test('offscreen.js scales worker pool dynamically up to 2 and stages secondary INIT until worker 0 warms the model cache', () => {
    const offscreenCode = fs.readFileSync(path.resolve('offscreen-src/offscreen.js'), 'utf8');
    const createdWorkers = [];
    const runtimeEvents = [];
    let msgHandler = null;

    class FakeWorker {
        constructor(url) {
            this.url = url;
            this.posted = [];
            this.onmessage = null;
            this.onerror = null;
            createdWorkers.push(this);
        }
        postMessage(m) {
            this.posted.push(m);
        }
        emit(data) {
            this.onmessage?.({ data });
        }
    }

    const sandbox = {
        Worker: FakeWorker,
        chrome: {
            runtime: {
                getURL: rel => `chrome-extension://test/${rel}`,
                onMessage: { addListener: fn => { msgHandler = fn; } },
                sendMessage: async m => { runtimeEvents.push(m); }
            }
        }
    };
    vm.runInNewContext(offscreenCode, sandbox, { filename: 'offscreen-src/offscreen.js' });

    // Initialize with 2 parallel torrent workers (5-minute chunking removed -> capped at MAX_WORKERS = 2)
    msgHandler({ target: 'offscreen', type: 'INIT', tabId: 42, videoId: 'longVid', workerCount: 2, asrEngine: 'turbo', spokenLang: 'es' }, {}, () => {});
    assert.equal(createdWorkers.length, 2);
    assert.equal(createdWorkers[0].posted.filter(m => m.kind === 'INIT').length, 1);
    assert.equal(createdWorkers[1].posted.length, 0);

    // Segments dispatched to secondary worker wait until worker 0 finishes loading/warming model
    msgHandler({ target: 'offscreen', type: 'TRANSCRIBE_SEGMENT', videoId: 'longVid', workerIndex: 1, segId: '2:10.00', startSec: 10, endSec: 20, streamPartials: true, pcm16B64: 'AAA=' }, {}, () => {});
    assert.equal(createdWorkers[1].posted.length, 0);

    // Worker 0 emits ready -> secondary worker receives INIT + flushed queued segment automatically, and event preserves tabId
    createdWorkers[0].emit({ kind: 'ready', videoId: 'longVid' });
    assert.ok(runtimeEvents.some(e => e.type === 'SUPRATUBE_WHISPER_EVENT' && e.tabId === 42 && e.payload?.kind === 'ready'));
    assert.equal(createdWorkers[1].posted.filter(m => m.kind === 'INIT').length, 1);
    const flushedSeg = createdWorkers[1].posted.find(m => m.kind === 'TRANSCRIBE_SEGMENT');
    assert.ok(flushedSeg);
    assert.equal(flushedSeg.streamPartials, true);

    // Subsequent INIT with higher requested workerCount still caps at 2 workers and initializes worker 1 immediately once warmed
    msgHandler({ target: 'offscreen', type: 'INIT', tabId: 42, videoId: 'longVid2', workerCount: 12, asrEngine: 'turbo', spokenLang: 'es' }, {}, () => {});
    assert.equal(createdWorkers.length, 2);
    assert.equal(createdWorkers[1].posted.filter(m => m.kind === 'INIT').length, 2);
});

test('background.js routes SUPRATUBE_WHISPER_EVENT via tabId and rebinds SUPRATUBE_WHISPER_SEGMENT after MV3 worker restart', async () => {
    const bg = fs.readFileSync(path.resolve('background.js'), 'utf8');
    let msgListener = null;
    const deliveredToTabs = [];
    const offscreenMsgs = [];
    const sessionData = {};

    const sandbox = {
        URL,
        TextDecoder,
        btoa: str => Buffer.from(str, 'binary').toString('base64'),
        chrome: {
            runtime: {
                id: 'ext_test',
                getManifest: () => ({ version: '1.0.67' }),
                onInstalled: { addListener() {} },
                onStartup: { addListener() {} },
                onMessage: { addListener: fn => { msgListener = fn; } },
                getContexts: async () => [{ documentUrl: 'chrome-extension://ext_test/offscreen.html' }],
                sendMessage: async payload => {
                    offscreenMsgs.push(payload);
                    return { ok: true };
                }
            },
            offscreen: { createDocument: async () => {} },
            tabs: {
                onRemoved: { addListener() {} },
                query: async () => [],
                sendMessage: async (tabId, msg) => {
                    deliveredToTabs.push({ tabId, msg });
                }
            },
            storage: {
                session: {
                    get: async k => ({ [k]: sessionData[k] }),
                    set: async obj => Object.assign(sessionData, obj),
                    remove: async k => { delete sessionData[k]; }
                },
                local: { get: async () => ({}), set: async () => {}, remove: async () => {} }
            },
            scripting: { executeScript: async () => [] },
            userScripts: { register: async () => {}, unregister: async () => {}, getScripts: async () => [], execute: async () => {} }
        },
        fetch: async () => ({ ok: false, status: 500 }),
        AbortController,
        setTimeout,
        clearTimeout,
        URLSearchParams
    };
    vm.runInNewContext(bg, sandbox, { filename: 'background.js' });

    // Even before any START in this fresh SW instance, an event carrying tabId routes cleanly to that tab
    msgListener({ type: 'SUPRATUBE_WHISPER_EVENT', tabId: 77, payload: { kind: 'ready', videoId: 'wakeVid' } }, {}, () => {});
    assert.equal(deliveredToTabs.length, 1);
    assert.equal(deliveredToTabs[0].tabId, 77);
    assert.equal(deliveredToTabs[0].msg?.payload?.kind, 'ready');

    // A segment sent after a fresh SW wake rebinds activeWhisperTabId/VideoId and succeeds instead of returning Sesión Whisper inactiva
    const segRes = await new Promise(resolve => {
        msgListener(
            { action: 'SUPRATUBE_WHISPER_SEGMENT', videoId: 'wakeVid', workerIndex: 0, segId: '1:0.00', startSec: 0, endSec: 5, pcm16B64: 'AAA=' },
            { tab: { id: 77 } },
            resolve
        );
    });
    assert.equal(segRes?.ok, true);
    assert.ok(offscreenMsgs.some(m => m.target === 'offscreen' && m.type === 'TRANSCRIBE_SEGMENT' && m.segId === '1:0.00'));
});

test('background.js handles SUPRATUBE_SET_ENABLED power switch, grayscale icon swap, and SUPRATUBE_INIT_TAB gating', async () => {
    const bg = fs.readFileSync(path.resolve('background.js'), 'utf8');
    let msgListener = null;
    const iconCalls = [];
    const titleCalls = [];
    const unregCalls = [];
    const regCalls = [];
    const offscreenMsgs = [];
    const executedInTabs = [];
    const storeData = {
        supratube_settings: { enabled: true, adSkip: true },
        supratube_github_cache: {
            extVersion: '1.0.67',
            sha: 'abc',
            modulos: Object.fromEntries(ORDEN_MODULOS.map(m => [m, m === 'config.js' ? "export const CFG = { version: '1.0.67' };" : '/*ok*/'])),
            codigoCompilado: '(() => { window.__supratubeEjecutado = true; })();'
        }
    };
    const tabStates = { 55: { executed: false } };

    const sandbox = {
        chrome: {
            runtime: {
                id: 'ext_power',
                getManifest: () => ({ version: '1.0.67' }),
                onInstalled: { addListener() {} },
                onStartup: { addListener() {} },
                onMessage: { addListener: fn => { msgListener = fn; } },
                sendMessage: async payload => { offscreenMsgs.push(payload); return { ok: true }; }
            },
            action: {
                setIcon: async arg => iconCalls.push(arg),
                setTitle: async arg => titleCalls.push(arg)
            },
            storage: {
                local: {
                    get: async keys => {
                        const out = {};
                        const arr = Array.isArray(keys) ? keys : [keys];
                        for (const k of arr) out[k] = storeData[k];
                        return out;
                    },
                    set: async obj => Object.assign(storeData, obj),
                    remove: async k => { delete storeData[k]; }
                },
                onChanged: { addListener() {} }
            },
            tabs: {
                onRemoved: { addListener() {} },
                query: async () => [{ id: 55, url: 'https://www.youtube.com/watch?v=test1234567' }],
                sendMessage: async () => ({ ok: true })
            },
            scripting: {
                executeScript: async opts => {
                    if (typeof opts?.func === 'function') return [{ result: { executed: tabStates[55].executed, hasTeardown: true } }];
                    return [{ result: true }];
                }
            },
            userScripts: {
                register: async list => regCalls.push(list),
                unregister: async arg => unregCalls.push(arg),
                getScripts: async () => [],
                execute: async opts => { executedInTabs.push(opts.target.tabId); tabStates[opts.target.tabId].executed = true; }
            }
        },
        fetch: async () => ({ ok: false, status: 500 }),
        Map,
        Promise,
        Date,
        AbortController,
        setTimeout,
        clearTimeout
    };
    vm.runInNewContext(bg, sandbox, { filename: 'background.js' });
    await Promise.resolve();
    await Promise.resolve();

    // Power OFF: swaps to grayscale off icons, unregisters userScript, and blocks SUPRATUBE_INIT_TAB
    const offRes = await new Promise(resolve => {
        msgListener({ action: 'SUPRATUBE_SET_ENABLED', enabled: false }, {}, resolve);
    });
    assert.equal(offRes?.ok, true);
    assert.equal(offRes?.enabled, false);
    assert.equal(storeData.supratube_settings.enabled, false);
    assert.equal(iconCalls[iconCalls.length - 1].path[128], '/icons/icon-128-off.png');
    assert.equal(titleCalls[titleCalls.length - 1].title, 'SupraTube (Apagado)');
    assert.ok(unregCalls.length >= 1);

    const initWhileOff = await new Promise(resolve => {
        msgListener({ action: 'SUPRATUBE_INIT_TAB' }, { tab: { id: 55 } }, resolve);
    });
    assert.equal(initWhileOff.desactivado, true);
    assert.equal(initWhileOff.inyectadoRemoto, false);
    assert.equal(initWhileOff.inyectadoLocalMain, false);

    // Power ON: restores color icon, re-registers userScript from cache, and injects into open unexecuted tab
    const onRes = await new Promise(resolve => {
        msgListener({ action: 'SUPRATUBE_SET_ENABLED', enabled: true }, {}, resolve);
    });
    assert.equal(onRes?.ok, true);
    assert.equal(onRes?.enabled, true);
    assert.equal(storeData.supratube_settings.enabled, true);
    assert.equal(iconCalls[iconCalls.length - 1].path[128], '/icons/icon-128.png');
    assert.equal(titleCalls[titleCalls.length - 1].title, 'SupraTube');
    assert.ok(regCalls.length >= 1);
    assert.ok(executedInTabs.includes(55));
});

test('background.js builds 10 diagonal ruby shine frames, restores base icon, and stops cleanly when disabled', async () => {
    const bg = fs.readFileSync(path.resolve('background.js'), 'utf8');
    let msgListener = null;
    const iconCalls = [];
    const alarmCreates = [];
    const alarmClears = [];
    const drawOps = [];
    const timers = [];
    let nextTimerId = 1;
    const storeData = { supratube_settings: { enabled: true } };

    class FakeOffscreenCanvas {
        constructor(w, h) {
            this.width = w;
            this.height = h;
        }
        getContext() {
            const self = this;
            return {
                globalCompositeOperation: 'source-over',
                fillStyle: '',
                clearRect() {},
                drawImage() {},
                save() {},
                restore() {},
                translate(x, y) {
                    if (self.width === 32) drawOps.push({ op: 'translate', x, y });
                },
                rotate(rad) {
                    if (self.width === 32) drawOps.push({ op: 'rotate', rad });
                },
                createLinearGradient() {
                    return { addColorStop() {} };
                },
                fillRect() {
                    if (self.width === 32) drawOps.push({ op: 'fillRect', gco: this.globalCompositeOperation });
                },
                getImageData(_x, _y, w, h) {
                    return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
                }
            };
        }
    }

    const sandbox = {
        OffscreenCanvas: FakeOffscreenCanvas,
        createImageBitmap: async () => ({ width: 128, height: 128, close() {} }),
        chrome: {
            runtime: {
                id: 'ext_shine',
                getURL: rel => `chrome-extension://ext_shine/${rel}`,
                getManifest: () => ({ version: '1.0.67' }),
                onInstalled: { addListener() {} },
                onStartup: { addListener() {} },
                onMessage: { addListener: fn => { msgListener = fn; } }
            },
            alarms: {
                create: (name, info) => alarmCreates.push({ name, info }),
                clear: async name => { alarmClears.push(name); },
                onAlarm: { addListener() {} }
            },
            action: {
                setIcon: async arg => iconCalls.push(arg),
                setTitle: async () => {}
            },
            storage: {
                local: {
                    get: async keys => {
                        const out = {};
                        const arr = Array.isArray(keys) ? keys : [keys];
                        for (const k of arr) out[k] = storeData[k];
                        return out;
                    },
                    set: async obj => Object.assign(storeData, obj),
                    remove: async k => { delete storeData[k]; }
                },
                onChanged: { addListener() {} }
            },
            tabs: {
                onRemoved: { addListener() {} },
                onActivated: { addListener() {} },
                query: async () => []
            },
            scripting: { executeScript: async () => [] },
            userScripts: { register: async () => {}, unregister: async () => {}, getScripts: async () => [], execute: async () => {} }
        },
        fetch: async () => ({ ok: true, blob: async () => ({}) }),
        Map,
        Promise,
        Date,
        Math,
        AbortController,
        setTimeout: (fn, ms) => {
            const id = nextTimerId++;
            timers.push({ id, fn, ms, cleared: false });
            return id;
        },
        clearTimeout: id => {
            const t = timers.find(item => item.id === id);
            if (t) t.cleared = true;
        }
    };

    vm.runInNewContext(bg, sandbox, { filename: 'background.js' });
    await Promise.resolve();
    await Promise.resolve();

    // 1. Frames move diagonally from left to right using source-atop clipping
    const frames = await sandbox.construirFramesBrilloRubi();
    assert.equal(frames.length, 10);
    assert.ok(frames[0][16] && frames[0][32] && frames[0][48]);
    const translates = drawOps.filter(o => o.op === 'translate').map(o => o.x);
    assert.equal(translates.length, 10);
    assert.ok(translates[0] < 0, 'shine must start off left edge');
    assert.ok(translates[9] > 32, 'shine must exit off right edge');
    for (let i = 1; i < translates.length; i++) {
        assert.ok(translates[i] > translates[i - 1], 'shine must sweep left to right');
    }
    const rotates = drawOps.filter(o => o.op === 'rotate');
    assert.ok(rotates.length === 10 && rotates.every(r => r.rad < 0), 'shine line must be tilted');
    const fills = drawOps.filter(o => o.op === 'fillRect');
    assert.ok(fills.length >= 20 && fills.every(f => f.gco === 'source-atop'), 'shine must clip inside ruby silhouette');

    // Wait for initial startup promise chain to settle, then clear startup timers
    await new Promise(r => setImmediate(r));
    sandbox.detenerBrilloRubi();

    // 2. Single sweep plays all 10 frames and restores base ruby icon
    iconCalls.length = 0;
    for (const t of timers) t.cleared = true;
    const baseIcon = await sandbox.construirImageDataIcono(true);
    const ok = await sandbox.ejecutarPasadaBrilloRubi({ repetir: false });
    assert.equal(ok, true);
    for (let i = 0; i < 12; i++) {
        const pending = timers.find(t => !t.cleared && t.ms === 55);
        if (!pending) break;
        pending.cleared = true;
        pending.fn();
    }
    await new Promise(r => setImmediate(r));
    assert.equal(iconCalls.length, 11);
    assert.equal(iconCalls[0].imageData, frames[0]);
    assert.equal(iconCalls[9].imageData, frames[9]);
    assert.equal(iconCalls[10].imageData, baseIcon);

    // 3. Disabling SupraTube stops shine timers, clears alarm, and leaves gray icon untouched
    alarmClears.length = 0;
    iconCalls.length = 0;
    const offRes = await new Promise(resolve => {
        msgListener({ action: 'SUPRATUBE_SET_ENABLED', enabled: false }, {}, resolve);
    });
    assert.equal(offRes?.ok, true);
    assert.equal(offRes?.enabled, false);
    assert.ok(alarmClears.includes('supratube_ruby_shine'));
    const offIcon = await sandbox.construirImageDataIcono(false);
    assert.equal(iconCalls[iconCalls.length - 1].imageData, offIcon);
    assert.ok(alarmCreates.some(a => a.name === 'supratube_ruby_shine'));
});
