import test from 'node:test';
import assert from 'node:assert/strict';
import {
    filterWhisperText,
    extractLeadingPunctuation,
    stripCaptionOverlap,
    LanguageVoter,
    computeLangSoftmax,
    selectRealtimeAsrSpec,
    normalizeAsrEngine,
    normalizeAiAudioLang,
    detectTranscriptTextLang,
    hasSherpaLanguageModel,
    formatStreamingTailText,
    formatTraditionalTwoLines,
    segmentTraditionalYouTubeCues,
    createLiveTraditionalSegmenter,
    trimIncompleteStreamingText,
    findBestSilenceCutSample,
    computeAdaptiveSpeechThreshold,
    gentleConditionPcm,
    SileroStreamingVadState,
    decodePcm16Base64ToFloat32,
    extractSpeechSpansFromProbs,
    splitParakeetWordsToSpans,
    alignWordsToVoiceDensity,
    projectWordTimingsToText,
    spokenTokenWeight,
    normalizePunctuationSpacing
} from '../offscreen-src/whisper-utils.js';

test('filterWhisperText suppresses instrumental single stopwords, hallucinations, and n-gram loops', () => {
    assert.equal(filterWhisperText(''), '');
    assert.equal(filterWhisperText('   ...   '), '');
    assert.equal(filterWhisperText('[Music]'), '');
    assert.equal(filterWhisperText('(applause)'), '');
    assert.equal(filterWhisperText('♪'), '');
    assert.equal(filterWhisperText('Thank you for watching.'), '');
    assert.equal(filterWhisperText('Thanks.'), '');
    // Empirically observed Whisper bleed on instrumental aqz-KE-bpKQ:
    assert.equal(filterWhisperText('I'), '');
    assert.equal(filterWhisperText('The'), '');
    assert.equal(filterWhisperText('the.'), '');
    assert.equal(filterWhisperText('El'), '');
    assert.equal(filterWhisperText('you'), '');
    assert.equal(filterWhisperText('You'), '');
    assert.equal(filterWhisperText('Music'), '');
    // Empirically observed CJK repetition loop collapsed <40% -> rejected cleanly:
    assert.equal(filterWhisperText('お客さん、お客さん、お客さん、お客さん、お客さん、お客さん'), '');
    assert.equal(filterWhisperText('hello hello hello hello hello hello hello'), '');
    // Partial stutter inside real sentence is collapsed cleanly while keeping the sentence:
    assert.equal(
        filterWhisperText('I think bueno bueno bueno we should go now.'),
        'I think bueno we should go now.'
    );
    // Genuine speech preserved intact:
    assert.equal(
        filterWhisperText('  Alright so here we are one of the elephants.  '),
        'Alright so here we are one of the elephants.'
    );
    assert.equal(filterWhisperText('Sí, claro.'), 'Sí, claro.');
});

test('stripCaptionOverlap removes repeated trailing/leading seam words across cut windows', () => {
    assert.equal(
        stripCaptionOverlap('here we are in front of', 'in front of the elephants'),
        'the elephants'
    );
    assert.equal(
        stripCaptionOverlap('First sentence ended.', 'Brand new sentence'),
        'Brand new sentence'
    );
    assert.equal(
        stripCaptionOverlap('one two', 'one two'),
        ''
    );
});

test('LanguageVoter locks after 2 agreeing detections and detects same-language auto abort', () => {
    const voter = new LanguageVoter();
    assert.equal(voter.forcedLanguage(), null);

    voter.observe({ lang: 'en', conf: 0.72, lockedConf: null, ts: 1000 });
    assert.equal(voter.locked, null);
    assert.equal(voter.shouldAbortForSameLanguage('es', false), false);

    voter.observe({ lang: 'en', conf: 0.85, lockedConf: null, ts: 2000 });
    assert.equal(voter.locked, 'en');
    assert.equal(voter.forcedLanguage(), 'en');
    assert.equal(voter.shouldAbortForSameLanguage('es', false), false);

    // Now test Spanish video when user IP language is 'es':
    voter.reset();
    voter.observe({ lang: 'es', conf: 0.61, lockedConf: null, ts: 3000 });
    voter.observe({ lang: 'es', conf: 0.78, lockedConf: null, ts: 4000 });
    assert.equal(voter.locked, 'es');
    assert.equal(voter.shouldAbortForSameLanguage('es', false), true);
    assert.equal(voter.shouldAbortForSameLanguage('es', true), false);

    // Redetect when locked confidence drops below 0.4 or after silence:
    voter.observe({ lang: 'fr', conf: 0.82, lockedConf: 0.12, ts: 5000 });
    assert.equal(voter.redetect, true);
    assert.equal(voter.forcedLanguage(), null);
    voter.observe({ lang: 'fr', conf: 0.88, lockedConf: 0.10, ts: 6000 });
    assert.equal(voter.locked, 'fr');
});

test('computeLangSoftmax normalizes logits and honors forced language above 0.2 probability', () => {
    const langs = [['en', 0], ['es', 1], ['fr', 2]];
    const data = new Float32Array([5.0, 2.0, 0.0]);
    const free = computeLangSoftmax(data, langs, null);
    assert.equal(free.chosen, 'en');
    assert.equal(free.detected, 'en');
    assert.ok(free.conf > 0.9);

    // Marginal tie where forced language is at 0.25 prob keeps locked language:
    const tieData = new Float32Array([Math.log(3), Math.log(1), Math.log(0.01)]);
    const kept = computeLangSoftmax(tieData, langs, 'es');
    assert.equal(kept.detected, 'en');
    assert.equal(kept.chosen, 'es');
    assert.ok(kept.lockedConf > 0.2);
});

test('leading dash targetLang (-es) bypasses legacy v1.0.9 shouldAbortForSameLanguage even with manualForce=false', () => {
    const voter = new LanguageVoter();
    voter.observe({ lang: 'es', conf: 0.9, ts: 1000 });
    voter.observe({ lang: 'es', conf: 0.92, ts: 2000 });
    assert.equal(voter.locked, 'es');
    // Standard auto-mode aborts on same-language Spanish video:
    assert.equal(voter.shouldAbortForSameLanguage('es', false), true);
    // Legacy v1.0.9 caller without manualForce arg (defaults to false) MUST NOT abort when targetLang is '-es':
    assert.equal(voter.shouldAbortForSameLanguage('-es'), false);
    assert.equal(voter.shouldAbortForSameLanguage('-es', false), false);
});

test('selectRealtimeAsrSpec routes the Top-3 MrBeast 5-language models (turbo, medium, small) with safe WebGPU and WASM fallbacks', () => {
    assert.equal(normalizeAsrEngine(''), 'turbo');
    assert.equal(normalizeAsrEngine('moonshine'), 'turbo');
    assert.equal(normalizeAsrEngine('sherpa'), 'turbo');
    assert.equal(normalizeAsrEngine('large-v3'), 'large-v3');
    assert.equal(normalizeAsrEngine('large-v2'), 'large-v2');
    assert.equal(normalizeAsrEngine('medium'), 'medium');
    assert.equal(normalizeAsrEngine('parakeet'), 'parakeet');
    assert.equal(normalizeAsrEngine('small'), 'small');
    assert.equal(normalizeAsrEngine('whisper'), 'small');
    assert.equal(normalizeAsrEngine('base'), 'base');
    assert.equal(normalizeAsrEngine('tiny'), 'tiny');
    assert.equal(normalizeAiAudioLang('es-419'), 'es');
    assert.equal(normalizeAiAudioLang('ru-RU'), 'ru');
    assert.equal(normalizeAiAudioLang('zh-Hans'), 'zh');
    assert.equal(normalizeAiAudioLang('ja-JP'), 'ja');
    assert.equal(normalizeAiAudioLang('fr'), 'auto');
    assert.equal(normalizeAiAudioLang('de'), 'auto');
    assert.equal(normalizeAiAudioLang('pt'), 'auto');
    assert.equal(hasSherpaLanguageModel('es'), true);
    assert.equal(hasSherpaLanguageModel('ja'), false);
    assert.equal(detectTranscriptTextLang('¿Cómo están todos aquí en el reto?', ''), 'es');
    assert.equal(detectTranscriptTextLang('We built this massive obstacle course and you will not believe what happened.', ''), 'en');
    assert.equal(detectTranscriptTextLang('Привет, добро пожаловать в игру!', ''), 'ru');
    assert.equal(detectTranscriptTextLang('欢迎来到现实版饥饿游戏挑战！', ''), 'zh');
    assert.equal(detectTranscriptTextLang('今回はハンガーゲームを再現しました！', ''), 'ja');

    // #1 Whisper Large-v3-Turbo (WebGPU f16 / no-f16) -> Whisper Medium -> Whisper Small
    const turboF16 = selectRealtimeAsrSpec('es-419', true, 'turbo', true);
    assert.equal(turboF16.primaryEngine, 'whisper');
    assert.equal(turboF16.requestedEngine, 'turbo');
    assert.equal(turboF16.lidAutoPromote, false);
    assert.equal(turboF16.candidates[0].id, 'onnx-community/whisper-large-v3-turbo');
    assert.equal(turboF16.candidates[0].device, 'webgpu');
    assert.deepEqual(turboF16.candidates[0].dtype, { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' });
    assert.equal(turboF16.candidates[1].id, 'onnx-community/whisper-medium-ONNX');
    assert.equal(turboF16.candidates[2].id, 'onnx-community/whisper-small');

    const turboNoF16 = selectRealtimeAsrSpec('en', true, 'turbo', false);
    assert.deepEqual(turboNoF16.candidates[0].dtype, { encoder_model: 'q4', decoder_model_merged: 'q4' });

    const turboNoWebGpu = selectRealtimeAsrSpec('', false, 'turbo', false);
    assert.equal(turboNoWebGpu.primaryEngine, 'whisper');
    assert.equal(turboNoWebGpu.candidates[0].id, 'onnx-community/whisper-small');
    assert.equal(turboNoWebGpu.candidates[0].device, 'wasm');

    // #2 Whisper Medium (WebGPU q4f16 / q4) -> Whisper Small
    const mediumSpec = selectRealtimeAsrSpec('ja', true, 'medium', true);
    assert.equal(mediumSpec.primaryEngine, 'whisper');
    assert.equal(mediumSpec.candidates[0].id, 'onnx-community/whisper-medium-ONNX');
    assert.equal(mediumSpec.candidates[0].device, 'webgpu');
    assert.deepEqual(mediumSpec.candidates[0].dtype, { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' });
    assert.equal(mediumSpec.candidates[1].id, 'onnx-community/whisper-small');

    // Legacy parakeet skips CJK languages automatically so Chinese/Japanese fall back to Whisper
    const parakeetZh = selectRealtimeAsrSpec('zh', true, 'parakeet', true);
    assert.equal(parakeetZh.primaryEngine, 'whisper');
    assert.equal(parakeetZh.candidates[0].id, 'onnx-community/whisper-small');

    const parakeetEs = selectRealtimeAsrSpec('es-419', true, 'parakeet', true);
    assert.equal(parakeetEs.primaryEngine, 'parakeet');
    assert.equal(parakeetEs.candidates[0].id, 'ysdede/parakeet-tdt-0.6b-v3-onnx');

    // #3 Whisper Small (WebGPU fp16/q4 & fp32/q4 + WASM q8 fallback)
    const smallGpuF16 = selectRealtimeAsrSpec('en', true, 'small', true);
    assert.equal(smallGpuF16.primaryEngine, 'whisper');
    assert.equal(smallGpuF16.candidates[0].id, 'onnx-community/whisper-small');
    assert.deepEqual(smallGpuF16.candidates[0].dtype, { encoder_model: 'fp16', decoder_model_merged: 'q4' });
    assert.equal(smallGpuF16.candidates[1].device, 'wasm');
    assert.equal(smallGpuF16.candidates[1].dtype, 'q8');

    const smallGpuNoF16 = selectRealtimeAsrSpec('en', true, 'small', false);
    assert.deepEqual(smallGpuNoF16.candidates[0].dtype, { encoder_model: 'fp32', decoder_model_merged: 'q4' });
    assert.ok(smallGpuNoF16.candidates.every(c => !/moonshine|sherpa/i.test(c.id)));

    const largeV3Spec = selectRealtimeAsrSpec('ru', true, 'large-v3', true);
    assert.equal(largeV3Spec.candidates[0].id, 'onnx-community/whisper-large-v3-ONNX');
    assert.deepEqual(largeV3Spec.candidates[0].dtype, { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' });

    const largeV2Spec = selectRealtimeAsrSpec('zh', true, 'large-v2', true);
    assert.equal(largeV2Spec.candidates[0].id, 'onnx-community/whisper-large-v2-ONNX');

    const baseSpec = selectRealtimeAsrSpec('es', true, 'base', true);
    assert.equal(baseSpec.candidates[0].id, 'onnx-community/whisper-base');
    assert.equal(baseSpec.candidates[1].device, 'wasm');

    const tinySpec = selectRealtimeAsrSpec('ja', true, 'tiny', true);
    assert.equal(tinySpec.candidates[0].id, 'onnx-community/whisper-tiny');
    assert.equal(tinySpec.candidates[1].device, 'wasm');
});

test('formatStreamingTailText truncates cleanly on word boundaries without losing trailing speech', () => {
    assert.equal(formatStreamingTailText('hello   world'), 'hello world');
    const longText = 'one two three four five six seven eight nine ten eleven twelve';
    const tail = formatStreamingTailText(longText, 28);
    assert.ok(tail.length <= 28);
    assert.ok(tail.endsWith('eleven twelve'));
});

test('computeAdaptiveSpeechThreshold raises floor gradually during steady background music and detects speech peaks above it', () => {
    let floor = 0.0015;
    for (let i = 0; i < 40; i++) {
        const res = computeAdaptiveSpeechThreshold(floor, 0.007, false);
        floor = res.nextNoiseFloor;
    }
    assert.ok(floor > 0.005 && floor <= 0.008, `noise floor adapted to music bed: ${floor}`);
    const musicHold = computeAdaptiveSpeechThreshold(floor, 0.0075, true);
    assert.equal(musicHold.isSpeech, false, 'steady music no longer locks VAD open after adaptation');

    const voicePeak = computeAdaptiveSpeechThreshold(floor, 0.025, false);
    assert.equal(voicePeak.isSpeech, true, 'clear speech peak above adapted floor triggers VAD');
});

test('SileroStreamingVadState rejects short transient pops and confirms sustained speech with hysteresis', () => {
    const vad = new SileroStreamingVadState({ onset: 0.45, offset: 0.30, minSpeechFrames: 8, minSilenceFrames: 13 });

    // 4-frame transient pop (< 8 frames) followed by 13 frames of silence must NOT confirm speech:
    assert.equal(vad.pushProb(0.8).justStarted, true);
    for (let i = 0; i < 3; i++) {
        const s = vad.pushProb(0.7);
        assert.equal(s.isSpeech, true);
        assert.equal(s.speechConfirmed, false);
    }
    for (let i = 0; i < 12; i++) {
        const s = vad.pushProb(0.05);
        assert.equal(s.isSpeech, true);
        assert.equal(s.justEnded, false);
    }
    const popEnd = vad.pushProb(0.05);
    assert.equal(popEnd.isSpeech, false);
    assert.equal(popEnd.justEnded, false, 'short transient pop must not emit justEnded confirmed speech');

    // Sustained speech (>= 8 frames) holds across minor dips (>= offset 0.30) and fires justEnded after 13 silence frames:
    assert.equal(vad.pushProb(0.6).justStarted, true);
    for (let i = 0; i < 6; i++) assert.equal(vad.pushProb(0.55).speechConfirmed, false);
    const confirmed = vad.pushProb(0.32); // 8th active frame >= offset 0.30
    assert.equal(confirmed.speechConfirmed, true);
    assert.equal(confirmed.isSpeech, true);
    for (let i = 0; i < 12; i++) {
        const s = vad.pushProb(0.1);
        assert.equal(s.isSpeech, true);
        assert.equal(s.justEnded, false);
    }
    const cleanEnd = vad.pushProb(0.1);
    assert.equal(cleanEnd.isSpeech, false);
    assert.equal(cleanEnd.justEnded, true);
});

test('gentleConditionPcm avoids amplifying quiet SFX/noise floor while mildly lifting quiet speech', () => {
    const noise = new Float32Array(256);
    for (let i = 0; i < noise.length; i++) noise[i] = (i % 2 === 0 ? 1 : -1) * 0.004;
    const condNoise = gentleConditionPcm(noise);
    let maxNoise = 0;
    for (let i = 0; i < condNoise.length; i++) maxNoise = Math.max(maxNoise, Math.abs(condNoise[i]));
    assert.ok(maxNoise < 0.015, `quiet room tone must not be boosted (max=${maxNoise})`);

    const quietSpeech = new Float32Array(256);
    for (let i = 0; i < quietSpeech.length; i++) quietSpeech[i] = Math.sin(i * 0.2) * 0.08;
    const condSpeech = gentleConditionPcm(quietSpeech);
    let maxQuiet = 0;
    for (let i = 0; i < condSpeech.length; i++) maxQuiet = Math.max(maxQuiet, Math.abs(condSpeech[i]));
    assert.ok(maxQuiet >= 0.12 && maxQuiet <= 0.48, `quiet speech gently lifted without over-gain (max=${maxQuiet})`);

    const normalSpeech = new Float32Array(256);
    for (let i = 0; i < normalSpeech.length; i++) normalSpeech[i] = Math.sin(i * 0.2) * 0.4;
    const condNormal = gentleConditionPcm(normalSpeech);
    let maxNormal = 0;
    for (let i = 0; i < condNormal.length; i++) maxNormal = Math.max(maxNormal, Math.abs(condNormal[i]));
    assert.ok(maxNormal >= 0.35 && maxNormal <= 0.45, `normal speech left unboosted (max=${maxNormal})`);
});

test('filterWhisperText suppresses empirical onomatopoeias, filler hallucinations, and non-Latin stray output on Latin videos', () => {
    for (const junk of ['Ahhh...', 'Jajaja', 'Oh!', 'Mmm', 'Rue de la Cicada', '9 o\'clock on', 'Nine o\'clock on.', 'Margerizer.', '1-0-0-0-0-0-0']) {
        assert.equal(filterWhisperText(junk, 'en'), '', `expected empty for junk: ${junk}`);
    }
    assert.equal(filterWhisperText('わっ', 'en'), '');
    assert.equal(filterWhisperText('고춧가루', 'es'), '');
    assert.equal(filterWhisperText('Para entender cómo medimos el ritmo.', 'es'), 'Para entender cómo medimos el ritmo.');
});

test('selectRealtimeAsrSpec routes turbo without WebGPU gracefully to Whisper Small WASM', () => {
    const turboWasm = selectRealtimeAsrSpec('es', false, 'turbo', false);
    assert.equal(turboWasm.candidates[0].id, 'onnx-community/whisper-small');
    assert.equal(turboWasm.candidates[0].device, 'wasm');
});

test('stripCaptionOverlap heals split leading edge words across cuts and removes partial-word seam overlaps', () => {
    assert.equal(
        stripCaptionOverlap('Él decía', 'cía niño o niña.'),
        'decía niño o niña.'
    );
    assert.equal(
        stripCaptionOverlap('when you understand this', 'derstand this you can'),
        'you can'
    );
    // Common short function words must NOT merge falsely into preceding words:
    assert.equal(
        stripCaptionOverlap('Hola', 'la mesa está lista'),
        'la mesa está lista'
    );
});

test('trimIncompleteStreamingText withholds partial trailing tokens while speaking and releases completed words', () => {
    assert.equal(trimIncompleteStreamingText('Hola pepi', true), 'Hola');
    assert.equal(trimIncompleteStreamingText('Hola pepito', false), 'Hola pepito');
    assert.equal(trimIncompleteStreamingText('Hola pepito.', true), 'Hola pepito.');
    assert.equal(trimIncompleteStreamingText('pepito', true), 'pepito');
});

test('findBestSilenceCutSample selects the quiet inter-word pause instead of active speech peaks', () => {
    const pcm = new Float32Array(4096);
    for (let i = 0; i < pcm.length; i++) {
        // Active vowel energy in [0..1400) and [2600..4096); silence valley centered around sample 2000.
        pcm[i] = (i >= 1400 && i < 2600) ? 0.0001 : 0.35 * Math.sin(i * 0.25);
    }
    const cut = findBestSilenceCutSample([{ start: 0, end: 4096, pcm }], 500, 3500, 3500);
    assert.ok(cut >= 1500 && cut <= 2500, `expected cut in silence valley, got ${cut}`);
});

test('createLiveTraditionalSegmenter stitches deferred leading dots, coalesces short fragments, and wraps 2 balanced lines', () => {
    const seg = createLiveTraditionalSegmenter({ maxCueChars: 76, maxLineChars: 42 });
    const c1 = seg.push('pepito dijo', { mode: 'final', nowMs: 1000 });
    assert.equal(c1, 'Pepito dijo');

    const c2 = seg.push('. Lo mas importante', { mode: 'final', nowMs: 1800 });
    assert.equal(c2, 'Pepito dijo. Lo mas importante');
    assert.equal(/^[.,;:!?…]/.test(c2), false);

    const c3 = seg.push('que piñas del monje', { mode: 'final', nowMs: 2600 });
    assert.equal(c3, 'Pepito dijo. Lo mas importante\nque piñas del monje');

    const c4 = seg.push('. entonces pepito dijo', { mode: 'final', nowMs: 3400 });
    assert.equal(c4, 'que piñas del monje. Entonces pepito dijo');
    assert.equal(/^[.,;:!?…]/.test(c4), false);

    const { leadPunct, rest } = extractLeadingPunctuation('. entonces pepito');
    assert.equal(leadPunct, '.');
    assert.equal(rest, 'entonces pepito');
    assert.equal(filterWhisperText('. entonces pepito', 'es'), 'entonces pepito');

    // Never splits inseparable compound connectors like "con lo que" across lines:
    const wrapped = formatTraditionalTwoLines('me basta con lo que siento yo y tú también', 32);
    assert.ok(wrapped.includes('\n'));
    assert.equal(/\bcon\s*\n\s*lo\b|\blo\s*\n\s*que\b/i.test(wrapped), false, `unexpected compound connector split: ${wrapped}`);

    // Batch EN and ES cues match YouTube lengths with 0 leading dots:
    const enTrad = segmentTraditionalYouTubeCues([
        { startSec: 0, endSec: 2, text: 'All right.' },
        { startSec: 2.2, endSec: 8.5, text: 'Now I have to say something when we start laughing it always feels slightly uncomfortable so to help us with that' }
    ]);
    assert.ok(enTrad.length >= 2);
    assert.ok(enTrad.every(c => c.text.length <= 72 && !/^[.,;:!?…]/.test(c.text)));

    const esTrad = segmentTraditionalYouTubeCues([
        { startSec: 1.0, endSec: 2.0, text: 'Me gustas' },
        { startSec: 2.1, endSec: 3.1, text: 'tú.' },
        { startSec: 3.2, endSec: 4.5, text: '. Pero vale,' },
        { startSec: 4.7, endSec: 7.0, text: 'te digo que sí.' }
    ]);
    assert.equal(esTrad[0].text, 'Me gustas tú pero vale, te digo que sí.');
    assert.ok(esTrad.every(c => !/^[.,;:!?…]/.test(c.text)));

    // Long continuous 132-char Sherpa stream never exceeds 2 lines or maxLineChars per line:
    const longUtterance = 'Sale de tu móvil junto a un identificador y el de la persona a la que estás escribiendo hacia los servidores. Entonces, saben incluso';
    const twoLineWrapped = formatTraditionalTwoLines(longUtterance, 42);
    const wrappedLines = twoLineWrapped.split('\n');
    assert.ok(wrappedLines.length <= 2, `expected <= 2 lines, got ${wrappedLines.length}: ${twoLineWrapped}`);
    assert.ok(wrappedLines.every(l => l.length <= 42), `line exceeded 42 chars: ${twoLineWrapped}`);

    const streamSeg = createLiveTraditionalSegmenter({ maxCueChars: 76, maxLineChars: 42 });
    for (const mode of ['interim', 'final']) {
        const out = streamSeg.push(longUtterance, { mode, nowMs: 4000 });
        const outLines = out.split('\n');
        assert.ok(outLines.length <= 2, `expected <= 2 ${mode} lines, got ${outLines.length}: ${out}`);
        assert.ok(outLines.every(l => l.length <= 42), `${mode} line exceeded 42 chars: ${out}`);
    }

    // SileroStreamingVadState reports isActiveVoice=false during trailing silence hysteresis frames:
    const vad = new SileroStreamingVadState({ onset: 0.36, offset: 0.22, minSpeechFrames: 2, minSilenceFrames: 4 });
    assert.equal(vad.pushProb(0.8).isActiveVoice, true);
    assert.equal(vad.pushProb(0.8).isActiveVoice, true);
    const silFrame = vad.pushProb(0.05);
    assert.equal(silFrame.isSpeech, true);
    assert.equal(silFrame.isActiveVoice, false);
});

test('decodePcm16Base64ToFloat32 and extractSpeechSpansFromProbs decode PCM16 cleanly and split long speech at silence valleys', () => {
    const srcPcm16 = new Int16Array([0, 16384, -16384, 32767, -32768]);
    const b64 = Buffer.from(srcPcm16.buffer, srcPcm16.byteOffset, srcPcm16.byteLength).toString('base64');
    const decoded = decodePcm16Base64ToFloat32(b64);
    assert.equal(decoded.length, 5);
    assert.ok(Math.abs(decoded[1] - 0.5) < 0.001);
    assert.ok(Math.abs(decoded[2] + 0.5) < 0.001);

    // 10s audio at 16kHz -> ~312 frames of 512 samples; silent around 5s (frame ~156), silence 0..0.3s and 9.4..10s:
    const sr = 16000;
    const frameSize = 512;
    const pcm = new Float32Array(sr * 10);
    const probs = new Float32Array(Math.floor(pcm.length / frameSize));
    for (let f = 0; f < probs.length; f++) {
        const sec = (f * frameSize) / sr;
        const isSil = sec < 0.4 || (sec >= 4.7 && sec <= 5.3) || sec > 9.3;
        probs[f] = isSil ? 0.02 : 0.85;
        for (let j = 0; j < frameSize; j++) {
            pcm[f * frameSize + j] = isSil ? 0.0001 : 0.25 * Math.sin((f * frameSize + j) * 0.2);
        }
    }

    const spans = extractSpeechSpansFromProbs(probs, pcm, { sampleRate: sr, frameSize, maxSpanSec: 6.5 });
    assert.ok(spans.length >= 2, `expected long speech split into >= 2 spans, got ${spans.length}`);
    for (const sp of spans) {
        const durSec = (sp.endSample - sp.startSample) / sr;
        assert.ok(durSec <= 6.6 && durSec >= 0.5, `unexpected span duration ${durSec}`);
    }

    // Default VAD thresholds catch BGM-masked quiet opening speech (~0.25 prob) without dropping words:
    const bgmProbs = new Float32Array(120).fill(0.05);
    for (let f = 20; f < 45; f++) bgmProbs[f] = 0.25;
    const bgmSpans = extractSpeechSpansFromProbs(bgmProbs, new Float32Array(120 * frameSize), { sampleRate: sr, frameSize });
    assert.equal(bgmSpans.length, 1);
    assert.ok(bgmSpans[0].startSample < 20 * frameSize);
    assert.ok(bgmSpans[0].endSample > 44 * frameSize);
});

test('10/10 punctuation normalization and MrBeast clause segmentation eliminate detached dots and screaming onomatopoeias', () => {
    assert.equal(normalizePunctuationSpacing('cayo anoche .   Entonces ,  sí'), 'cayo anoche. Entonces, sí');
    assert.equal(normalizePunctuationSpacing('¡Vamos!¡Venga!'), '¡Vamos! ¡Venga!');
    assert.equal(normalizePunctuationSpacing('morir.¿Soy el primero? Oigan,¿qué pasa?'), 'morir. ¿Soy el primero? Oigan, ¿qué pasa?');
    assert.equal(normalizePunctuationSpacing('that$250,000 prize'), 'that $250,000 prize');
    for (const scream of ['WoOOoO!', 'YeaAHHhH!', 'Ohh…', 'Ugh!', 'Whoa!', 'Argh!']) {
        assert.equal(filterWhisperText(scream, 'en'), '', `expected empty for onomatopoeia: ${scream}`);
    }

    const mrSegs = segmentTraditionalYouTubeCues([
        { startSec: 1.0, endSec: 2.1, text: 'pepito se' },
        { startSec: 2.2, endSec: 3.4, text: 'cayo anoche .' },
        { startSec: 3.5, endSec: 4.8, text: ' entonces fue' }
    ]);
    assert.equal(mrSegs.length, 1);
    assert.equal(mrSegs[0].text, 'Pepito se cayo anoche. Entonces fue');
    assert.equal(/\s+[.,;:!?…]/.test(mrSegs[0].text), false);

    const pkSpans = splitParakeetWordsToSpans([
        { text: 'Hola.', start_time: 0.1, end_time: 0.5 },
        { text: '¿Cómo', start_time: 1.1, end_time: 1.4 },
        { text: 'estás?', start_time: 1.45, end_time: 1.9 }
    ], 'Hola. ¿Cómo estás?', 10.0, 12.5, 'es');
    assert.equal(pkSpans.length, 2);
    assert.equal(pkSpans[0].text, 'Hola.');
    assert.equal(pkSpans[1].text, '¿Cómo estás?');
    assert.equal(pkSpans[1].startSec, 11.1);
});

test('extractSpeechSpansFromProbs preserves unpadded voice bounds and alignWordsToVoiceDensity tracks acoustic onset', () => {
    const sr = 16000;
    const frameSize = 512;
    const probs = new Float32Array(180).fill(0.03);
    // Burst 1: frames 15..35 (~0.48s..1.12s); 0.54s pause; Burst 2: frames 52..75 (~1.66s..2.40s)
    for (let f = 15; f < 35; f++) probs[f] = 0.88;
    for (let f = 52; f < 75; f++) probs[f] = 0.90;

    const spans = extractSpeechSpansFromProbs(probs, new Float32Array(180 * frameSize), { sampleRate: sr, frameSize });
    assert.equal(spans.length, 2, '0.54s unpadded pause must stay split into 2 phrase spans');
    assert.equal(spans[0].voiceStartSample, 15 * frameSize);
    assert.equal(spans[0].voiceEndSample, 35 * frameSize);
    assert.ok(spans[0].startSample < spans[0].voiceStartSample, 'encoder context keeps preRoll before voice onset');

    const aligned = alignWordsToVoiceDensity('hola mundo hoy', probs, {
        frameSize,
        sampleRate: sr,
        segStartSec: 10,
        voiceStartSample: spans[0].voiceStartSample,
        voiceEndSample: spans[0].voiceEndSample
    });
    assert.equal(aligned.length, 3);
    assert.ok(Math.abs(aligned[0].s - (10 + (15 * frameSize) / sr)) <= 0.03);
    assert.ok(aligned[2].e <= +(10 + (35 * frameSize) / sr + 0.02).toFixed(2));

    const projected = projectWordTimingsToText(aligned, 'hello world today right', 10.48, 11.12);
    assert.equal(projected.length, 4);
    assert.equal(projected[0].s, aligned[0].s);
    assert.ok(projected[3].e <= aligned[2].e + 0.02);
});

test('v1.0.19 acoustic onset backtracking, spokenTokenWeight, pause-skipping alignment, and splitOne word timing preservation', () => {
    const sr = 16000;
    const frameSize = 512;
    const probs = new Float32Array(120).fill(0.02);
    // Soft consonant ramp at frames 18..19 (0.11, 0.15) before crossing onset at frame 20, plus trailing low tail at frame 35 (0.13)
    probs[18] = 0.11;
    probs[19] = 0.15;
    for (let f = 20; f < 35; f++) probs[f] = 0.85;
    probs[35] = 0.13;
    const spans = extractSpeechSpansFromProbs(probs, new Float32Array(120 * frameSize), { sampleRate: sr, frameSize });
    assert.equal(spans.length, 1);
    assert.equal(spans[0].voiceStartSample, 18 * frameSize);
    assert.equal(spans[0].voiceEndSample, 35 * frameSize);

    // Spoken number token receives realistic syllable weight > short words:
    assert.ok(spokenTokenWeight('$250,000') > spokenTokenWeight('that') * 3);

    // Internal pause frame (prob=0.05) inside span gets near-zero density so following word lands after pause:
    const pauseProbs = new Float32Array(40).fill(0.85);
    for (let f = 10; f < 22; f++) pauseProbs[f] = 0.04;
    const aligned = alignWordsToVoiceDensity('uno dos', pauseProbs, {
        frameSize,
        sampleRate: sr,
        segStartSec: 0,
        voiceStartSample: 0,
        voiceEndSample: 40 * frameSize
    });
    assert.equal(aligned.length, 2);
    assert.ok(aligned[1].s >= (20 * frameSize) / sr, `expected second word to jump past pause, got s=${aligned[1].s}`);

    // segmentTraditionalYouTubeCues preserves split word timings even when seg.words length differs from normalized word count:
    const longSegs = segmentTraditionalYouTubeCues([{
        startSec: 1.0,
        endSec: 6.0,
        text: 'Twelve teams are competing right now for the big prize inside the arena',
        words: [
            { w: 'Twelve', s: 1.0, e: 1.3 },
            { w: 'teams', s: 1.3, e: 1.6 },
            { w: 'competing', s: 1.6, e: 2.2 },
            { w: 'right', s: 2.2, e: 2.5 },
            { w: 'now', s: 2.5, e: 3.0 },
            { w: 'for', s: 3.0, e: 3.3 },
            { w: 'the', s: 3.3, e: 3.5 },
            { w: 'prize', s: 3.5, e: 6.0 }
        ]
    }], { maxCueChars: 42, maxLineChars: 40 });
    assert.ok(longSegs.length >= 2);
    assert.ok(longSegs[1].words?.length > 0 && longSegs[1].words[0].s >= longSegs[0].endSec - 0.05);
});

test('v1.0.20 punctuation no longer delays next-sentence onset and interim segmenter rolls immediately on 1 incoming word', () => {
    // 1. Trailing sentence punctuation adds 0 extra delay weight vs non-punctuated words:
    assert.equal(spokenTokenWeight('noviembre.'), spokenTokenWeight('noviembre'));

    // 2. Even on a 2-sentence cue separated by a pause, "Primero" aligns immediately after the pause without punctuation drag:
    const probs = new Float32Array(50).fill(0.85);
    for (let f = 24; f < 30; f++) probs[f] = 0.03; // pause frames 24..29 (~0.77s..0.96s), leaving 24 active frames for 'noviembre' & 20 for 'Primero'
    const aligned = alignWordsToVoiceDensity('noviembre. Primero', probs, {
        frameSize: 512,
        sampleRate: 16000,
        segStartSec: 0,
        voiceStartSample: 0,
        voiceEndSample: 50 * 512
    });
    assert.equal(aligned.length, 2);
    assert.ok(aligned[1].s <= 1.0, `expected 'Primero' to jump right after pause (<=1.0s), got s=${aligned[1].s}`);

    // 3. createLiveTraditionalSegmenter in interim mode rolls long prevClause bottom line onto row 0 when 1 word arrives:
    const liveSeg = createLiveTraditionalSegmenter({ maxCueChars: 76, maxLineChars: 42 });
    const row12 = liveSeg.push('evidente, mover la fecha. El estreno se mantuvo en el 17 de noviembre. ¿Por qué?', { mode: 'final', nowMs: 1000 });
    assert.ok(row12.includes('17 de noviembre. ¿Por qué?'));
    const jumped = liveSeg.push('Primero', { mode: 'interim', nowMs: 1400 });
    assert.equal(jumped, 'mantuvo en el 17 de noviembre. ¿Por qué?\nPrimero');
});
