// Pure helpers for on-device Whisper ASR filtering, language voting, and overlap cleanup.

const HALLUC_RE = [
    /^(?:thank you|thanks|thanks for watching|thank you for watching|gracias|obrigado|merci)[\s.!]*$/i,
    /^(?:bye|goodbye|adios|adiós|see you|the end|subtitles by|transcribed by|subtítulos|music|música|applause|aplausos|laughter|risas|cheering|clapping)[\s.!]*$/i,
    /^(?:ah+|oh+|uh+|eh+|um+|hm+|mm+|mhm+|sh+|wow+|ooh+|aah+|ha{2,}|(?:ha){2,}|he{2,}|(?:he){2,}|ho+|(?:ho){2,}|(?:ja){2,}|(?:je){2,}|w+o+o+h*o*|(?:wo+)+|w+o+a+h+|w+h+o+a+|y+a+y+|y+e+a+h+|y+e+p+|y+u+p+|a+r+g+h+|u+g+h+|o+o+f+|o+u+c+h+|o+w+|e+w+|h+u+h+|n+a+h+|m+e+h+|p+s+s+t+|b+r+r+|g+r+r+|p+h+e+w+|w+h+e+w+|u+f+|u+y+|a+y+|b+u+a+h+|b+a+h+|p+u+f+|z+a+s+|b+o+o+m+|b+a+n+g+|p+o+w+)[\s.,!?\-…]*$/i,
    /^(?:(?:ah+|oh+|uh+|eh+|um+|hm+|mm+|mhm+|woo+|whoa+|woah+|ugh+|oof+|ow+|ha+|he+|ja+|je+)[\s.,!?\-…]+){1,6}$/i,
    /^(?:rue de la cicada|9 o'?clock on|nine o'?clock on|margerizer|\d+(?:[.\-\s]\d+){4,}.*)[\s.,!?]*$/i,
    /^\[[^\]]*\]$/,
    /^\([^)]*\)$/,
    /^\*[^*]*\*$/,
    /^♪.*♪$/,
    /^♪+$/
];

const LEADING_INTERJECTION_RE = /^(?:w+o+o+h*o*|w+o+a+h+|w+h+o+a+|a+r+g+h+|u+g+h+|o+o+f+|o+h{2,}|a+h{2,}|u+h+|u+m+|h+m+|y+e+a+h{2,}|y+a+y+)[,!?.…\s]+/i;

const LATIN_LANGS = new Set(['en', 'es', 'fr', 'de']);
const LATIN_CHAR_RE = /[a-zA-ZáéíóúüñÁÉÍÓÚÜÑàâçèêëîïôùûÿœäöß]/u;

const SINGLE_STOPWORD_RE = /^(?:the|an?|el|la|los|las|lo|le|les|un|una|uno|unas|unos|de|del|al|en|con|por|para|and|or|but|so|if|of|to|in|on|at|it|is|as|be|by|we|you|your|he|she|me|my|they|this|that|um+|uh+|ah+|eh+|oh+|hm+|mm+|mhm+|sh+|music|song)$/i;

function normBase(code) {
    const clean = String(code || '').trim().toLowerCase().replace(/_/g, '-');
    return clean ? clean.split('-')[0] : '';
}

function normWord(word) {
    return String(word || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, '');
}

/** Collapse zero-width noise, detached spaces before punctuation, and missing spaces after sentence marks. */
export function normalizePunctuationSpacing(txt = '') {
    return String(txt ?? '')
        .replace(/[\u200b-\u200d\ufeff]/g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s+([.,;:!?…])/g, '$1')
        .replace(/([¿¡])\s+/g, '$1')
        .replace(/([!?…])(?=[¿¡\p{L}\p{N}])/gu, '$1 ')
        .replace(/([.,;:])([¿¡])/g, '$1 $2')
        .replace(/([a-z]{2,})\$(?=\d)/g, '$1 $')
        .replace(/\.{2,}/g, '…')
        .replace(/([,;:])\s*\1+/g, '$1')
        .trim();
}

/** Filter Whisper non-speech hallucinations, instrumental stopword artifacts, and repeated n-gram loops. */
export function filterWhisperText(raw, expectedLang = '') {
    let t = normalizePunctuationSpacing(raw);
    if (!t || !/[\p{L}\p{N}]/u.test(t)) return '';
    const baseExpected = normBase(expectedLang);
    if (LATIN_LANGS.has(baseExpected) && !LATIN_CHAR_RE.test(t)) return '';
    for (const re of HALLUC_RE) {
        if (re.test(t)) return '';
    }
    if (LEADING_INTERJECTION_RE.test(t)) {
        const stripped = t.replace(LEADING_INTERJECTION_RE, '').trim();
        if (stripped.split(/\s+/).filter(Boolean).length >= 2) {
            t = stripped;
        }
    }

    const core = t.replace(/[\p{P}\p{S}\s]/gu, '');
    if (core.length <= 1) return '';
    const strippedPunct = t.replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '');
    if (SINGLE_STOPWORD_RE.test(strippedPunct)) return '';

    const cjkNoSpace = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(t) && !/\s/.test(t);
    let units = cjkNoSpace ? Array.from(t) : t.split(' ');
    for (let n = 1; n <= 6; n++) {
        let i = 0;
        const out = [];
        while (i < units.length) {
            if (i + n <= units.length) {
                const gram = units.slice(i, i + n).map(normWord).join(' ').trim();
                if (gram) {
                    let reps = 1;
                    while (
                        i + (reps + 1) * n <= units.length &&
                        units.slice(i + reps * n, i + (reps + 1) * n).map(normWord).join(' ').trim() === gram
                    ) {
                        reps++;
                    }
                    if (reps >= 3) {
                        out.push(...units.slice(i, i + n));
                        i += reps * n;
                        continue;
                    }
                }
            }
            out.push(units[i++]);
        }
        units = out;
    }

    const collapsed = normalizePunctuationSpacing(units.join(cjkNoSpace ? '' : ' ').replace(/^[.,;:!?…\-–—]+\s*/, ''));
    if (!collapsed || collapsed.length < t.length * 0.4) return '';
    for (const re of HALLUC_RE) {
        if (re.test(collapsed)) return '';
    }
    return collapsed;
}

const INSEPARABLE_PAIR_RE = /^(?:(?:con|de|a|por|en)\s+lo|lo\s+que|con\s+que|de\s+que|a\s+que|para\s+que|por\s+que|sin\s+que|hasta\s+que|desde\s+que|antes\s+de|despu[eé]s\s+de|en\s+la|de\s+la|a\s+la|por\s+la|con\s+la|de\s+el|a\s+el|of\s+the|in\s+the|to\s+the|for\s+the|on\s+the|with\s+the|from\s+the|going\s+to|want\s+to|have\s+to)$/i;
const ORPHAN_PREP_RE = /^(?:el|la|los|las|lo|un|una|de|del|a|al|en|con|por|para|sin|sobre|entre|hasta|y|e|o|u|ni|que|the|an?|of|to|in|on|at|for|with|from|by|as|or|and)$/i;
const CONT_CONN_RE = /^(?:que|de|del|a|al|para|por|con|sin|como|cuando|porque|pero|sino|y|e|o|u|ni|donde|quien|cual|aunque|mientras|hasta|that|to|for|with|of|from|into|and|but|or|nor|because|when|where|while|who|which|as|if|than)$/i;
const SENTENCE_STARTER_RE = /^(?:entonces|luego|ahora|despu[eé]s|adem[aá]s|bueno|mire|mira|oye|then|now|however|anyway|meanwhile)$/i;
const SPLIT_CONJ_RE = /^(?:y|e|pero|porque|cuando|como|donde|para|que|aunque|mientras|o|and|but|because|when|where|while|so|that|which|who|or|if)$/i;

/** Separate Sherpa/ASR deferred leading punctuation (e.g. ". Lo mas...") from the spoken body. */
export function extractLeadingPunctuation(rawText = '') {
    const t = String(rawText ?? '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
    if (!t) return { leadPunct: '', rest: '' };
    const m = t.match(/^([.,;:!?…]+)\s*(.*)$/);
    if (!m) {
        return { leadPunct: '', rest: normalizePunctuationSpacing(t.replace(/^[\-–—]+\s*/, '')) };
    }
    return {
        leadPunct: m[1],
        rest: normalizePunctuationSpacing(m[2].replace(/^[.,;:!?…\-–—]+\s*/, ''))
    };
}

function capitalizeSentenceStart(txt = '') {
    const clean = String(txt || '').trim();
    if (!clean) return '';
    return clean.replace(/^([¿¡"'(\[«]*)([a-záéíóúüñ])/u, (_m, pfx, ch) => `${pfx}${ch.toUpperCase()}`);
}

function splitBalancedTwoLines(clean, maxLineChars) {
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

        const wL = normWord(words[w]);
        const wR = normWord(words[w + 1]);
        const wPrev = w > 0 ? normWord(words[w - 1]) : '';
        const wNext = w + 2 < words.length ? normWord(words[w + 2]) : '';

        const minBalancedForPunct = Math.round(maxLineChars * 0.42);
        if (/[.!?…]$/.test(words[w])) score += leftLen >= minBalancedForPunct ? 32 : 6;
        else if (/[,;:]$/.test(words[w])) score += leftLen >= minBalancedForPunct ? 20 : 4;
        else if (SPLIT_CONJ_RE.test(wR)) score += 12;

        if (INSEPARABLE_PAIR_RE.test(`${wL} ${wR}`)) score -= 60;
        if (wL === 'lo' && wR === 'que' && /^(?:con|de|a|por|en)$/i.test(wPrev)) score -= 60;
        if (wR === 'lo' && wNext === 'que' && /^(?:con|de|a|por|en)$/i.test(wL)) score -= 60;
        if (!/[.,;:!?…]$/.test(words[w]) && ORPHAN_PREP_RE.test(wL)) score -= 18;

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

/** Wrap a single YouTube cue into at most 2 visually balanced lines, keeping compound connectors intact. */
export function formatTraditionalTwoLines(text = '', maxLineChars = 42) {
    const clean = String(text ?? '')
        .replace(/\r?\n/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[.,;:!?…\-–—]+\s*/, '')
        .trim();
    if (!clean || clean.length <= maxLineChars) return clean;

    const directPair = splitBalancedTwoLines(clean, maxLineChars);
    if (directPair) return directPair.join('\n');

    const words = clean.split(' ');
    const lines = [];
    let idx = 0;
    const minPref = Math.max(8, Math.floor(maxLineChars * 0.45));

    while (idx < words.length) {
        const rem = words.slice(idx).join(' ');
        const pair = splitBalancedTwoLines(rem, maxLineChars);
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

            const wL = normWord(word);
            const wR = normWord(words[idx + w + 1]);
            const wPrev = w > 0 ? normWord(words[idx + w - 1]) : '';
            const wNext = w + 2 < remWords ? normWord(words[idx + w + 2]) : '';

            let bonus = 0;
            if (/[.!?…]$/.test(word)) bonus += 32;
            else if (/[,;:]$/.test(word)) bonus += 20;
            else if (SPLIT_CONJ_RE.test(wR)) bonus += 12;

            if (INSEPARABLE_PAIR_RE.test(`${wL} ${wR}`)) bonus -= 60;
            if (wL === 'lo' && wR === 'que' && /^(?:con|de|a|por|en)$/i.test(wPrev)) bonus -= 60;
            if (wR === 'lo' && wNext === 'que' && /^(?:con|de|a|por|en)$/i.test(wL)) bonus -= 60;
            if (!/[.,;:!?…]$/.test(word) && ORPHAN_PREP_RE.test(wL)) bonus -= 18;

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

/** Normalize raw ASR segments into natural YouTube-style cues (no leading dots, no tiny orphaned shards, balanced clause splits). */
export function segmentTraditionalYouTubeCues(rawSegments = [], { maxCueChars = 72, maxLineChars = 42, maxMergeGapSec = 2.2 } = {}) {
    if (!Array.isArray(rawSegments) || !rawSegments.length) return [];

    const cleaned = [];
    for (let i = 0; i < rawSegments.length; i++) {
        const seg = rawSegments[i];
        if (!seg) continue;
        const startSec = Number(seg.startSec ?? seg.start ?? 0);
        const endSec = Math.max(startSec + 0.05, Number(seg.endSec ?? seg.end ?? startSec + 1));
        const { leadPunct, rest } = extractLeadingPunctuation(seg.text || '');

        if (leadPunct && cleaned.length > 0) {
            const prev = cleaned[cleaned.length - 1];
            if (startSec - prev.endSec <= 3.5 && !/[.,;:!?…]$/.test(prev.text)) {
                prev.text += leadPunct[0];
            }
        }
        if (!rest) continue;

        const normRest = normalizePunctuationSpacing(rest);
        if (!normRest) continue;
        const rawStartsLower = /^[a-záéíóúñü]/.test(normRest);
        cleaned.push({
            ...seg,
            startSec,
            endSec,
            text: normRest,
            words: Array.isArray(seg.words) ? seg.words : [],
            rawStartsLower,
            hadLeadPunct: Boolean(leadPunct)
        });
    }

    for (let i = 0; i < cleaned.length - 1; i++) {
        const cur = cleaned[i];
        const nxt = cleaned[i + 1];
        const gap = nxt.startSec - cur.endSec;
        if (gap <= 1.5 && /\.{1,3}$/.test(cur.text)) {
            const firstWord = normWord(nxt.text.split(/\s+/)[0] || '');
            const curWc = cur.text.split(/\s+/).length;
            const isNewSentenceAdv = SENTENCE_STARTER_RE.test(firstWord);
            if (!isNewSentenceAdv && ((!nxt.hadLeadPunct && nxt.rawStartsLower) || (CONT_CONN_RE.test(firstWord) && (cur.text.length < 48 || curWc <= 4)))) {
                cur.text = cur.text.replace(/\.{1,3}$/, '');
                if (/^[A-ZÁÉÍÓÚÑÜ]/.test(nxt.text) && (CONT_CONN_RE.test(firstWord) || nxt.rawStartsLower)) {
                    nxt.text = nxt.text[0].toLowerCase() + nxt.text.slice(1);
                }
            }
        }
    }

    for (let i = 0; i < cleaned.length; i++) {
        if (i === 0 || /[.!?…]$/.test(cleaned[i - 1].text)) {
            cleaned[i].text = capitalizeSentenceStart(cleaned[i].text);
        }
    }

    const effMergeGap = Math.max(0.05, Number(maxMergeGapSec) || 2.2);
    const merged = [];
    for (let i = 0; i < cleaned.length; i++) {
        const cur = {
            startSec: cleaned[i].startSec,
            endSec: cleaned[i].endSec,
            text: cleaned[i].text,
            words: Array.isArray(cleaned[i].words) ? [...cleaned[i].words] : []
        };
        while (i + 1 < cleaned.length) {
            const nxt = cleaned[i + 1];
            const gap = nxt.startSec - cur.endSec;
            const wc = cur.text.split(/\s+/).length;
            const nxtWc = nxt.text.split(/\s+/).length;
            const endsSent = /[.!?…]$/.test(cur.text);
            const combLen = cur.text.length + 1 + nxt.text.length;
            if (
                gap <= effMergeGap &&
                combLen <= maxCueChars &&
                (
                    (!endsSent && gap <= Math.min(1.8, effMergeGap)) ||
                    (wc <= 4 && gap <= Math.min(1.8, effMergeGap)) ||
                    (nxtWc <= 3 && gap <= Math.min(1.5, effMergeGap)) ||
                    (cur.text.length <= 34 && gap <= Math.min(1.1, effMergeGap))
                )
            ) {
                if (endsSent && cur.text.length > 44 && nxt.text.length > 24) break;
                cur.text = normalizePunctuationSpacing(`${cur.text} ${nxt.text}`);
                cur.endSec = nxt.endSec;
                if (Array.isArray(nxt.words) && nxt.words.length) {
                    cur.words.push(...nxt.words);
                }
                i++;
            } else {
                break;
            }
        }
        merged.push(cur);
    }

    const out = [];
    const splitOne = seg => {
        const t = seg.text.trim();
        if (t.length <= maxCueChars) {
            const wordsOut = Array.isArray(seg.words) && seg.words.length
                ? projectWordTimingsToText(seg.words, t, seg.startSec, seg.endSec)
                : [];
            out.push({ ...seg, text: t, displayText: formatTraditionalTwoLines(t, maxLineChars), ...(wordsOut.length ? { words: wordsOut } : {}) });
            return;
        }
        const words = t.split(/\s+/);
        const numPieces = Math.max(2, Math.ceil(t.length / Math.round(maxCueChars * 0.75)));
        const idealLen = t.length / numPieces;
        let bestIdx = -1;
        let bestScore = -Infinity;
        let accLen = 0;

        for (let w = 0; w < words.length - 1; w++) {
            accLen += (w > 0 ? 1 : 0) + words[w].length;
            const remLen = t.length - accLen - 1;
            if (accLen < 16 || accLen > maxCueChars || remLen < 12) continue;
            const wL = normWord(words[w]);
            const wR = normWord(words[w + 1]);
            const distPenalty = Math.abs(accLen - Math.min(maxCueChars - 8, idealLen)) * 0.8;
            let bonus = 0;
            if (/[.!?…]$/.test(words[w])) bonus = 48;
            else if (/[,;:]$/.test(words[w])) bonus = 34;
            else if (SPLIT_CONJ_RE.test(wR)) bonus = 16;
            if (INSEPARABLE_PAIR_RE.test(`${wL} ${wR}`)) bonus -= 50;
            const score = bonus - distPenalty;
            if (score > bestScore) {
                bestScore = score;
                bestIdx = w;
            }
        }
        if (bestIdx === -1) {
            let cur = 0;
            for (let w = 0; w < words.length - 1; w++) {
                cur += (w > 0 ? 1 : 0) + words[w].length;
                if (cur <= maxCueChars) bestIdx = w;
            }
        }
        if (bestIdx < 0 || bestIdx >= words.length - 1) {
            out.push({ ...seg, text: t, displayText: formatTraditionalTwoLines(t, maxLineChars) });
            return;
        }
        const leftTxt = words.slice(0, bestIdx + 1).join(' ');
        const rightTxt = words.slice(bestIdx + 1).join(' ');
        let baseWords = Array.isArray(seg.words) ? seg.words : [];
        if (baseWords.length > 0 && baseWords.length !== words.length) {
            baseWords = projectWordTimingsToText(baseWords, t, seg.startSec, seg.endSec);
        }
        const hasSegWords = baseWords.length === words.length;
        const leftWords = hasSegWords ? baseWords.slice(0, bestIdx + 1) : baseWords;
        const rightWords = hasSegWords ? baseWords.slice(bestIdx + 1) : baseWords;
        const ratio = leftTxt.length / t.length;
        const midSec = hasSegWords && leftWords.length && rightWords.length
            ? +Math.max(seg.startSec + 0.05, Math.min(seg.endSec - 0.05, (leftWords[leftWords.length - 1].e + rightWords[0].s) / 2)).toFixed(2)
            : +(seg.startSec + (seg.endSec - seg.startSec) * ratio).toFixed(2);
        const mappedLeft = leftWords.length ? projectWordTimingsToText(leftWords, leftTxt, seg.startSec, midSec) : [];
        out.push({
            ...seg,
            endSec: midSec,
            text: leftTxt,
            displayText: formatTraditionalTwoLines(leftTxt, maxLineChars),
            ...(mappedLeft.length ? { words: mappedLeft } : {})
        });
        splitOne({ ...seg, startSec: midSec, text: rightTxt, words: rightWords });
    };

    for (let i = 0; i < merged.length; i++) splitOne(merged[i]);
    return out;
}

/**
 * Stateful streaming cue segmenter that emulates traditional YouTube 2-line captions in real time:
 * stitches deferred leading dots onto the previous clause, heals mid-clause false periods,
 * coalesces short fragments, and maintains balanced 2-line rollover cues.
 */
export function createLiveTraditionalSegmenter({ maxCueChars = 76, maxLineChars = 42 } = {}) {
    let prevClause = '';
    let prevTs = 0;

    const reset = () => {
        prevClause = '';
        prevTs = 0;
    };

    const push = (rawText, { mode = 'final', nowMs = Date.now(), isShorts = false } = {}) => {
        const effMaxCue = isShorts ? Math.min(58, maxCueChars) : maxCueChars;
        const effMaxLine = isShorts ? Math.min(32, maxLineChars) : maxLineChars;
        const { leadPunct, rest } = extractLeadingPunctuation(rawText || '');

        if (leadPunct && prevClause && nowMs - prevTs <= 3500) {
            if (!/[.,;:!?…]$/.test(prevClause)) {
                prevClause += leadPunct[0];
            }
        }

        if (!rest) {
            return prevClause ? formatTraditionalTwoLines(prevClause, effMaxLine) : '';
        }

        let cleanRest = normalizePunctuationSpacing(rest);
        const isPrefix = Boolean(prevClause) && cleanRest.toLowerCase().startsWith(prevClause.toLowerCase());
        if (isPrefix) prevClause = '';

        if (!leadPunct && prevClause && nowMs - prevTs <= 1800 && /\.{1,3}$/.test(prevClause)) {
            const firstWord = normWord(cleanRest.split(/\s+/)[0] || '');
            const startsLower = /^[a-záéíóúñü]/.test(cleanRest);
            if (startsLower || (CONT_CONN_RE.test(firstWord) && prevClause.length < 48)) {
                prevClause = prevClause.replace(/\.{1,3}$/, '');
                if (/^[A-ZÁÉÍÓÚÑÜ]/.test(cleanRest) && CONT_CONN_RE.test(firstWord)) {
                    cleanRest = cleanRest[0].toLowerCase() + cleanRest.slice(1);
                }
            }
        }

        if (!prevClause || /[.!?…]$/.test(prevClause)) {
            cleanRest = capitalizeSentenceStart(cleanRest);
        }

        const isFinal = mode === 'final' || mode === 'cut';
        if (isFinal) {
            const pieces = cleanRest.length > effMaxCue
                ? segmentTraditionalYouTubeCues([{ startSec: 0, endSec: 2, text: cleanRest }], { maxCueChars: effMaxCue, maxLineChars: effMaxLine }).map(c => c.text)
                : [cleanRest];
            const firstPiece = pieces[0] || cleanRest;
            const recent = Boolean(prevClause) && nowMs - prevTs <= 2600;
            const prevWc = prevClause ? prevClause.split(/\s+/).length : 0;
            const prevEndsSent = /[.!?…]$/.test(prevClause);

            let activeText = pieces.length >= 2
                ? `${pieces[pieces.length - 2]} ${pieces[pieces.length - 1]}`
                : pieces[pieces.length - 1];
            if (pieces.length === 1 && recent) {
                const wholeCombined = normalizePunctuationSpacing(`${prevClause} ${firstPiece}`);
                if ((!prevEndsSent || prevClause.length <= 42 || prevWc <= 6) && wholeCombined.length <= effMaxCue) {
                    activeText = wholeCombined;
                } else {
                    const firstWc = firstPiece.split(/\s+/).length;
                    if (firstPiece.length < 42 || firstWc <= 6) {
                        const twoLines = formatTraditionalTwoLines(prevClause, effMaxLine).split('\n');
                        const prevTail = twoLines[twoLines.length - 1] || '';
                        const tailCombined = prevTail ? normalizePunctuationSpacing(`${prevTail} ${firstPiece}`) : firstPiece;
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

const SEAM_COMMON_SHORT_RE = /^(?:el|la|lo|le|un|de|en|es|se|si|no|ya|mi|tu|su|al|me|te|to|of|in|on|is|it|at|as|by|be|we|he|or|an|so|if|do|go|up|my)$/i;

/** Remove overlapping seam words and heal mid-word edge truncations across ASR window boundaries. */
export function stripCaptionOverlap(prevText, nextText) {
    const prev = String(prevText || '').trim();
    const next = String(nextText || '').trim();
    if (!prev || !next) return next;

    const prevWords = prev.split(/\s+/);
    const nextWords = next.split(/\s+/);
    const maxK = Math.min(10, prevWords.length, nextWords.length);

    for (let k = maxK; k >= 1; k--) {
        let match = true;
        for (let j = 0; j < k; j++) {
            const a = normWord(prevWords[prevWords.length - k + j]);
            const b = normWord(nextWords[j]);
            if (!a || a !== b) {
                match = false;
                break;
            }
        }
        if (match) {
            return nextWords.slice(k).join(' ').trim();
        }
    }

    for (let k = maxK; k >= 2; k--) {
        const prevAnchor = normWord(prevWords[prevWords.length - k]);
        const nextFirst = normWord(nextWords[0]);
        if (nextFirst.length >= 2 && prevAnchor.length > nextFirst.length && prevAnchor.endsWith(nextFirst)) {
            let tailMatch = true;
            for (let j = 1; j < k; j++) {
                const a = normWord(prevWords[prevWords.length - k + j]);
                const b = normWord(nextWords[j]);
                if (!a || a !== b) {
                    tailMatch = false;
                    break;
                }
            }
            if (tailMatch) {
                return nextWords.slice(k).join(' ').trim();
            }
        }
    }

    const prevLastRaw = prevWords[prevWords.length - 1].replace(/[.,!?;:…]+$/u, '');
    const prevLast = normWord(prevLastRaw);
    const nextFirstRaw = nextWords[0];
    const nextFirst = normWord(nextFirstRaw);
    if (
        nextFirst.length >= 2 &&
        !SEAM_COMMON_SHORT_RE.test(nextFirst) &&
        prevLast.length >= nextFirst.length + 2 &&
        prevLast.endsWith(nextFirst)
    ) {
        const leadPunct = nextFirstRaw.match(/^[¿¡"'(\[«]+/u)?.[0] || '';
        const trailPunct = nextFirstRaw.match(/[.,!?;:…]+$/u)?.[0] || '';
        const healedWords = nextWords.slice();
        healedWords[0] = `${leadPunct}${prevLastRaw}${trailPunct}`;
        return healedWords.join(' ').trim();
    }

    return next;
}

/** Compute softmax over Whisper language token logits and honor locked language above threshold. */
export function computeLangSoftmax(data, langs, forced) {
    let maxV = -Infinity;
    let maxLang = 'en';
    const vals = [];
    for (let i = 0; i < langs.length; i++) {
        const [lang, id] = langs[i];
        const v = data[id];
        if (v > maxV) {
            maxV = v;
            maxLang = lang;
        }
        vals.push([lang, v]);
    }
    let sum = 0;
    const probs = {};
    for (let i = 0; i < vals.length; i++) {
        const [lang, v] = vals[i];
        const e = Math.exp(v - maxV);
        probs[lang] = e;
        sum += e;
    }
    if (sum > 0) {
        for (const k in probs) probs[k] /= sum;
    }
    let chosen = maxLang;
    if (forced && (probs[forced] ?? 0) >= 0.2) {
        chosen = forced;
    }
    return {
        chosen,
        detected: maxLang,
        conf: probs[maxLang] || 0,
        lockedConf: forced ? (probs[forced] ?? 0) : null
    };
}

/** Hysteresis voter that locks onto consistent spoken language before suppressing re-detection jitter. */
export class LanguageVoter {
    constructor() {
        this.reset();
    }

    reset() {
        this.locked = null;
        this.lastLang = null;
        this.streak = 0;
        this.lockedAt = 0;
        this.redetect = false;
    }

    forcedLanguage() {
        return (this.locked && !this.redetect) ? this.locked : null;
    }

    observe({ lang, conf = 0, lockedConf = null, ts = Date.now(), silenceMs = 0 }) {
        if (lang === this.lastLang) {
            this.streak++;
        } else {
            this.lastLang = lang;
            this.streak = 1;
        }

        if (this.locked) {
            if ((lockedConf ?? 0) < 0.4 || silenceMs >= 4000 || ts - this.lockedAt >= 30000) {
                this.redetect = true;
            }
            if (this.redetect && this.streak >= 2) {
                this.locked = lang;
                this.lockedAt = ts;
                this.redetect = false;
            }
        } else if ((this.streak >= 2 && conf >= 0.45) || (this.streak >= 1 && conf >= 0.85)) {
            this.locked = lang;
            this.lockedAt = ts;
            this.redetect = false;
        }
    }

    shouldAbortForSameLanguage(targetLang, manualForce = false) {
        if (manualForce || !this.locked) return false;
        const lockedBase = normBase(this.locked);
        const targetBase = normBase(targetLang);
        return Boolean(lockedBase && targetBase && lockedBase === targetBase);
    }
}

const PARAKEET_V3_REPO = Object.freeze({
    id: 'ysdede/parakeet-tdt-0.6b-v3-onnx',
    files: ['encoder-model.int8.onnx', 'decoder_joint-model.int8.onnx', 'vocab.txt']
});

const SUPPORTED_AI_AUDIO_LANGS = new Set(['auto', 'es', 'en', 'ru', 'zh', 'ja']);
const DEFAULT_ASR_ENGINE = 'turbo';

/** Normalize user-selected ASR engine name across all 8 benchmarked local engines. */
export function normalizeAsrEngine(engine = DEFAULT_ASR_ENGINE) {
    const clean = String(engine || '').trim().toLowerCase();
    if (clean === 'large-v3' || clean === 'largev3' || clean === 'large') return 'large-v3';
    if (clean === 'large-v2' || clean === 'largev2') return 'large-v2';
    if (clean === 'medium') return 'medium';
    if (clean === 'parakeet') return 'parakeet';
    if (clean === 'small' || clean === 'whisper') return 'small';
    if (clean === 'base') return 'base';
    if (clean === 'tiny') return 'tiny';
    return 'turbo';
}

/** Normalize user-selected spoken audio language override ('auto' or ISO code supported for forced transcription). */
export function normalizeAiAudioLang(lang = 'auto') {
    const clean = String(lang || '').trim().toLowerCase().split(/[-_]/)[0];
    return SUPPORTED_AI_AUDIO_LANGS.has(clean) ? clean : 'auto';
}

/** Whether a base language uses dedicated streaming Sherpa resources (deprecated in favor of multilingual Top-3). */
export function hasSherpaLanguageModel(lang = '') {
    return Boolean(normBase(lang) && ['en', 'es', 'fr', 'de'].includes(normBase(lang)));
}

/** Infer primary ISO language code from transcribed text output (used when Parakeet auto-detects speech). */
export function detectTranscriptTextLang(text = '', fallback = '') {
    const t = String(text || '').trim();
    if (!t) return normBase(fallback);
    if (/[ぁ-んァ-ヶ]/u.test(t)) return 'ja';
    if (/[\u4e00-\u9fff]/u.test(t)) return 'zh';
    if (/[а-яё]/iu.test(t)) return 'ru';
    if (/[áéíóúñü¿¡]/i.test(t)) return 'es';
    const esScore = (t.match(/\b(?:el|la|los|las|de|del|en|con|para|por|una|uno|que|pero|como|aquí|está|están|son|hay|más|muy|vamos|tengo|sí|no)\b/gi) || []).length;
    const enScore = (t.match(/\b(?:the|and|for|that|this|with|you|are|was|have|has|not|but|they|your|what|here|there|we|i'm|it's|don't|got)\b/gi) || []).length;
    if (esScore > enScore && esScore >= 1) return 'es';
    if (enScore > esScore && enScore >= 1) return 'en';
    return normBase(fallback);
}

/** Select the optimal real-time ASR spec among the 8 benchmarked MrBeast 5-language models. */
export function selectRealtimeAsrSpec(spokenLang = '', hasWebGpu = true, preferredEngine = DEFAULT_ASR_ENGINE, hasShaderF16 = true) {
    const engine = normalizeAsrEngine(preferredEngine);
    const base = normBase(spokenLang);

    const makeLargeGpu = (key, id) => (hasWebGpu
        ? {
            engine: 'whisper',
            key,
            id,
            device: 'webgpu',
            dtype: hasShaderF16
                ? { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' }
                : { encoder_model: 'q4', decoder_model_merged: 'q4' },
            lang: base || null,
            session_options: {}
        }
        : null);

    const makeCompactGpu = (key, id) => (hasWebGpu
        ? {
            engine: 'whisper',
            key,
            id,
            device: 'webgpu',
            dtype: hasShaderF16
                ? { encoder_model: 'fp16', decoder_model_merged: 'q4' }
                : { encoder_model: 'fp32', decoder_model_merged: 'q4' },
            lang: base || null,
            session_options: {}
        }
        : null);

    const makeCompactWasm = (key, id) => ({
        engine: 'whisper',
        key,
        id,
        device: 'wasm',
        dtype: 'q8',
        lang: base || null,
        session_options: { graphOptimizationLevel: 'basic' }
    });

    const whisperLargeV3Gpu = makeLargeGpu('large-v3', 'onnx-community/whisper-large-v3-ONNX');
    const whisperLargeV2Gpu = makeLargeGpu('large-v2', 'onnx-community/whisper-large-v2-ONNX');
    const whisperTurboGpu = makeLargeGpu('turbo', 'onnx-community/whisper-large-v3-turbo');
    const whisperMediumGpu = makeLargeGpu('medium', 'onnx-community/whisper-medium-ONNX');
    const whisperSmallGpu = makeCompactGpu('small', 'onnx-community/whisper-small');
    const whisperBaseGpu = makeCompactGpu('base', 'onnx-community/whisper-base');
    const whisperTinyGpu = makeCompactGpu('tiny', 'onnx-community/whisper-tiny');

    const whisperSmallWasm = makeCompactWasm('small', 'onnx-community/whisper-small');
    const whisperBaseWasm = makeCompactWasm('base', 'onnx-community/whisper-base');
    const whisperTinyWasm = makeCompactWasm('tiny', 'onnx-community/whisper-tiny');

    const parakeetWasm = {
        engine: 'parakeet',
        key: 'parakeet',
        id: PARAKEET_V3_REPO.id,
        device: 'wasm',
        dtype: 'int8',
        backend: 'wasm',
        lang: base || 'auto',
        files: PARAKEET_V3_REPO.files
    };

    const candidates = [];
    if (engine === 'large-v3') {
        if (whisperLargeV3Gpu) candidates.push(whisperLargeV3Gpu);
        if (whisperTurboGpu) candidates.push(whisperTurboGpu);
        if (whisperSmallGpu) candidates.push(whisperSmallGpu);
        candidates.push(whisperSmallWasm);
    } else if (engine === 'large-v2') {
        if (whisperLargeV2Gpu) candidates.push(whisperLargeV2Gpu);
        if (whisperTurboGpu) candidates.push(whisperTurboGpu);
        if (whisperSmallGpu) candidates.push(whisperSmallGpu);
        candidates.push(whisperSmallWasm);
    } else if (engine === 'medium') {
        if (whisperMediumGpu) candidates.push(whisperMediumGpu);
        if (whisperSmallGpu) candidates.push(whisperSmallGpu);
        candidates.push(whisperSmallWasm, whisperBaseWasm);
    } else if (engine === 'parakeet') {
        if (base !== 'zh' && base !== 'ja') candidates.push(parakeetWasm);
        if (whisperSmallGpu) candidates.push(whisperSmallGpu);
        candidates.push(whisperSmallWasm);
    } else if (engine === 'small') {
        if (whisperSmallGpu) candidates.push(whisperSmallGpu);
        candidates.push(whisperSmallWasm, whisperBaseWasm);
    } else if (engine === 'base') {
        if (whisperBaseGpu) candidates.push(whisperBaseGpu);
        candidates.push(whisperBaseWasm, whisperTinyWasm);
    } else if (engine === 'tiny') {
        if (whisperTinyGpu) candidates.push(whisperTinyGpu);
        candidates.push(whisperTinyWasm);
    } else {
        if (whisperTurboGpu) candidates.push(whisperTurboGpu);
        if (whisperMediumGpu) candidates.push(whisperMediumGpu);
        if (whisperSmallGpu) candidates.push(whisperSmallGpu);
        candidates.push(whisperSmallWasm);
    }

    return {
        primaryEngine: candidates[0].engine,
        requestedEngine: engine,
        lidAutoPromote: false,
        lang: base || 'auto',
        candidates
    };
}

/** Keep streaming Zipformer partial text readable in 1-2 lines without breaking words. */
export function formatStreamingTailText(rawText = '', maxChars = 135) {
    const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length <= maxChars) return clean;
    const offset = clean.length - maxChars;
    if (clean[offset - 1] === ' ') {
        return clean.slice(offset).trim();
    }
    const tail = clean.slice(offset);
    const firstSpace = tail.indexOf(' ');
    return (firstSpace >= 0 ? tail.slice(firstSpace + 1) : tail).trim();
}

/** Withhold an incomplete trailing word while the speaker is still mid-word on an interim streaming buffer. */
export function trimIncompleteStreamingText(rawText = '', isSpeakingNow = false) {
    const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!clean || !isSpeakingNow) return clean;
    if (/[.?!…]["')\]»]*$/u.test(clean)) return clean;
    const words = clean.split(' ');
    if (words.length >= 3 || (words.length === 2 && words[0].length >= 4)) {
        return words.slice(0, -1).join(' ');
    }
    return clean;
}

/** Find the quietest inter-word silence valley in [searchFrom, searchTo] to avoid mid-word cuts. */
export function findBestSilenceCutSample(chunks, searchFrom, searchTo, fallbackSample = searchTo) {
    const from = Math.floor(Number(searchFrom) || 0);
    const to = Math.floor(Number(searchTo) || 0);
    if (!Array.isArray(chunks) || !chunks.length || to - from < 512) return fallbackSample;

    const len = to - from;
    const buf = new Float32Array(len);
    let copiedAny = false;
    for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        if (!c?.pcm || c.end <= from || c.start >= to) continue;
        const a = Math.max(from, c.start);
        const b = Math.min(to, c.end);
        if (b > a) {
            buf.set(c.pcm.subarray(a - c.start, b - c.start), a - from);
            copiedAny = true;
        }
    }
    if (!copiedAny) return fallbackSample;

    const frameSize = 512;
    const hop = 256;
    const frameRms = [];
    const frameCenter = [];
    for (let off = 0; off + frameSize <= len; off += hop) {
        let sum = 0;
        for (let k = 0; k < frameSize; k++) {
            const s = buf[off + k];
            sum += s * s;
        }
        frameRms.push(Math.sqrt(sum / frameSize));
        frameCenter.push(from + off + (frameSize >> 1));
    }
    if (!frameRms.length) return fallbackSample;

    let bestSample = fallbackSample;
    let bestEnergy = Infinity;
    for (let i = 0; i < frameRms.length; i++) {
        const smoothed = frameRms.length >= 3
            ? 0.25 * frameRms[Math.max(0, i - 1)] + 0.5 * frameRms[i] + 0.25 * frameRms[Math.min(frameRms.length - 1, i + 1)]
            : frameRms[i];
        if (smoothed < bestEnergy) {
            bestEnergy = smoothed;
            bestSample = frameCenter[i];
        }
    }
    return bestSample;
}

/** Adaptive noise-floor speech detector that separates voice from background music/ambience. */
export function computeAdaptiveSpeechThreshold(noiseFloor = 0.0015, rms = 0, recentlyActive = false) {
    const clampedFloor = Math.min(0.015, Math.max(0.0012, Number(noiseFloor) || 0.0015));
    const startThreshold = Math.max(0.0032, clampedFloor * 2.2);
    const holdThreshold = Math.max(0.0020, clampedFloor * 1.45);
    const isSpeech = rms > startThreshold || (recentlyActive && rms > holdThreshold);
    let nextNoiseFloor = clampedFloor;
    if (!isSpeech) {
        nextNoiseFloor = clampedFloor * 0.94 + rms * 0.06;
    } else if (rms <= 0.015) {
        // Steady music/ambience slightly above floor still slowly adapts the bed without chasing loud speech.
        nextNoiseFloor = clampedFloor * 0.94 + rms * 0.06;
    }
    nextNoiseFloor = Math.min(0.015, Math.max(0.0012, nextNoiseFloor));
    return { isSpeech, nextNoiseFloor, startThreshold, holdThreshold };
}

/** High-pass condition PCM gently without amplifying quiet background SFX/room tone (< 0.025 peak). */
export function gentleConditionPcm(rawPcm, state = null) {
    const len = rawPcm?.length || 0;
    const out = new Float32Array(len);
    if (!len) return out;

    let prevIn = state ? (Number(state.prevIn) || 0) : rawPcm[0];
    let prevOut = state ? (Number(state.prevOut) || 0) : 0;
    let maxAbs = 0;
    for (let i = 0; i < len; i++) {
        const x = rawPcm[i];
        const y = x - prevIn + 0.975 * prevOut;
        prevIn = x;
        prevOut = y;
        out[i] = y;
        const abs = Math.abs(y);
        if (abs > maxAbs) maxAbs = abs;
    }
    if (state) {
        state.prevIn = prevIn;
        state.prevOut = prevOut;
    }

    if (maxAbs >= 0.025 && maxAbs < 0.25) {
        const gain = Math.min(2.2, 0.45 / maxAbs);
        for (let i = 0; i < len; i++) {
            const scaled = out[i] * gain;
            out[i] = scaled < -1 ? -1 : (scaled > 1 ? 1 : scaled);
        }
    }
    return out;
}

/** Hysteresis state machine for frame-by-frame Silero VAD v5 streaming gating (512-sample frames at 16 kHz). */
export class SileroStreamingVadState {
    constructor({ onset = 0.45, offset = 0.30, minSpeechFrames = 8, minSilenceFrames = 13 } = {}) {
        this.onset = onset;
        this.offset = offset;
        this.minSpeechFrames = minSpeechFrames;
        this.minSilenceFrames = minSilenceFrames;
        this.reset();
    }

    reset() {
        this.inSpeech = false;
        this.activeFrames = 0;
        this.silenceFrames = 0;
        this.speechConfirmed = false;
    }

    pushProb(prob) {
        if (!this.inSpeech) {
            if (prob >= this.onset) {
                this.inSpeech = true;
                this.activeFrames = 1;
                this.silenceFrames = 0;
                this.speechConfirmed = this.minSpeechFrames <= 1;
                return {
                    isSpeech: true,
                    isActiveVoice: true,
                    justStarted: true,
                    justEnded: false,
                    speechConfirmed: this.speechConfirmed
                };
            }
            return {
                isSpeech: false,
                isActiveVoice: false,
                justStarted: false,
                justEnded: false,
                speechConfirmed: false
            };
        }

        const activeVoice = prob >= this.offset;
        if (activeVoice) {
            this.activeFrames++;
            this.silenceFrames = 0;
            if (this.activeFrames >= this.minSpeechFrames) {
                this.speechConfirmed = true;
            }
        } else {
            this.silenceFrames++;
        }

        if (this.silenceFrames >= this.minSilenceFrames) {
            const wasConfirmed = this.speechConfirmed;
            this.reset();
            return {
                isSpeech: false,
                isActiveVoice: false,
                justStarted: false,
                justEnded: wasConfirmed,
                speechConfirmed: false
            };
        }

        return {
            isSpeech: true,
            isActiveVoice: activeVoice,
            justStarted: false,
            justEnded: false,
            speechConfirmed: this.speechConfirmed
        };
    }
}

/** Decode base64-encoded little-endian PCM16 mono bytes into normalized [-1, 1] Float32 samples. */
export function decodePcm16Base64ToFloat32(b64 = '') {
    const clean = String(b64 || '').trim();
    if (!clean) return new Float32Array(0);
    let u8;
    if (typeof atob === 'function') {
        const bin = atob(clean);
        u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    } else {
        u8 = new Uint8Array(Buffer.from(clean, 'base64'));
    }
    const sampleCount = Math.floor(u8.byteLength / 2);
    const out = new Float32Array(sampleCount);
    const dv = new DataView(u8.buffer, u8.byteOffset, sampleCount * 2);
    for (let i = 0; i < sampleCount; i++) {
        out[i] = dv.getInt16(i * 2, true) / 32768;
    }
    return out;
}

/** Convert per-frame VAD probabilities into bounded, voice-merged speech spans preserving unpadded onset/offset boundaries. */
export function extractSpeechSpansFromProbs(
    probs = [],
    pcm = null,
    {
        sampleRate = 16000,
        frameSize = 512,
        onset = 0.22,
        offset = 0.12,
        minSpeechFrames = 3,
        minSilenceFrames = 7,
        preRollSec = 0.32,
        postRollSec = 0.34,
        mergeGapSec = 0.14,
        maxSpanSec = 4.8
    } = {}
) {
    const totalSamples = pcm?.length ?? (probs?.length || 0) * frameSize;
    if (!probs?.length || totalSamples <= 0) return [];

    const vad = new SileroStreamingVadState({ onset, offset, minSpeechFrames, minSilenceFrames });
    const raw = [];
    let inSpan = false;
    let spanStart = 0;
    let lastActiveEnd = 0;
    let lastVocalEnd = 0;
    const vocalEndFloor = Math.max(offset, 0.16);

    for (let i = 0; i < probs.length; i++) {
        const p = Number(probs[i]) || 0;
        const st = vad.pushProb(p);
        if (!inSpan && st.isSpeech) {
            inSpan = true;
            // Backtrack across soft consonant/vowel onset ramps above 0.09 (up to ~160ms).
            const prevEndFrame = raw.length ? Math.ceil(raw[raw.length - 1].endSample / frameSize) : 0;
            let onsetFrame = i;
            let steps = 0;
            while (onsetFrame > prevEndFrame && steps < 5 && (Number(probs[onsetFrame - 1]) || 0) >= 0.09) {
                onsetFrame--;
                steps++;
            }
            spanStart = onsetFrame * frameSize;
            lastActiveEnd = Math.min(totalSamples, (i + 1) * frameSize);
            lastVocalEnd = p >= vocalEndFloor ? lastActiveEnd : 0;
        } else if (inSpan && st.isSpeech) {
            if (st.isActiveVoice) {
                lastActiveEnd = Math.min(totalSamples, (i + 1) * frameSize);
                if (p >= vocalEndFloor) lastVocalEnd = lastActiveEnd;
            }
        } else if (inSpan && !st.isSpeech) {
            if (st.justEnded) {
                const trimEnd = lastVocalEnd > spanStart ? lastVocalEnd : lastActiveEnd;
                raw.push({
                    startSample: spanStart,
                    endSample: Math.max(spanStart + frameSize, Math.min(totalSamples, trimEnd))
                });
            }
            inSpan = false;
            lastVocalEnd = 0;
        }
    }

    if (inSpan && (vad.speechConfirmed || lastActiveEnd - spanStart >= minSpeechFrames * frameSize)) {
        const trimEnd = lastVocalEnd > spanStart ? lastVocalEnd : lastActiveEnd;
        raw.push({
            startSample: spanStart,
            endSample: Math.min(totalSamples, Math.max(spanStart + frameSize, trimEnd))
        });
    }
    if (!raw.length) return [];

    const preRoll = Math.round(preRollSec * sampleRate);
    const postRoll = Math.round(postRollSec * sampleRate);
    const mergeGap = Math.round(mergeGapSec * sampleRate);
    const maxSpan = Math.round(maxSpanSec * sampleRate);

    // Merge consecutive raw voice spans ONLY across short unpadded pauses before adding encoder context padding.
    const voiceMerged = [raw[0]];
    for (let i = 1; i < raw.length; i++) {
        const prev = voiceMerged[voiceMerged.length - 1];
        const cur = raw[i];
        const mergedEnd = Math.max(prev.endSample, cur.endSample);
        const estPaddedDur = mergedEnd - prev.startSample + preRoll + postRoll;
        if (cur.startSample - prev.endSample < mergeGap && estPaddedDur <= maxSpan) {
            prev.endSample = mergedEnd;
        } else {
            voiceMerged.push(cur);
        }
    }

    const out = [];
    const chunks = pcm ? [{ start: 0, end: pcm.length, pcm }] : [];
    const useSplitOverlap = maxSpanSec >= 10;
    const tailPad = useSplitOverlap ? Math.round(sampleRate * 0.16) : 0;
    const headOverlap = useSplitOverlap ? Math.round(sampleRate * 0.24) : 0;
    const minCutAdvance = Math.max(Math.round(sampleRate * 1.5), Math.round(maxSpan * 0.54));
    const targetCutOffset = Math.max(minCutAdvance, Math.round(maxSpan * 0.78));

    for (let i = 0; i < voiceMerged.length; i++) {
        const voiceStart = voiceMerged[i].startSample;
        const voiceEnd = voiceMerged[i].endSample;
        let cur = Math.max(0, voiceStart - preRoll);
        const end = Math.min(totalSamples, voiceEnd + postRoll);
        let continuedFromPrev = false;
        while (end - cur > maxSpan) {
            const minCut = cur + minCutAdvance;
            const maxCut = Math.min(end, cur + maxSpan - tailPad);
            const fallbackCut = Math.min(maxCut, cur + targetCutOffset);
            let cut = chunks.length
                ? findBestSilenceCutSample(chunks, minCut, maxCut, fallbackCut)
                : fallbackCut;
            if (!Number.isFinite(cut) || cut <= cur + Math.round(sampleRate * 1.0)) {
                cut = fallbackCut;
            }
            const segEnd = Math.min(end, cut + tailPad);
            const vStart = Math.max(cur, Math.min(segEnd, voiceStart));
            const vEnd = Math.max(vStart + frameSize, Math.min(segEnd, voiceEnd));
            out.push({ startSample: cur, endSample: segEnd, voiceStartSample: vStart, voiceEndSample: vEnd, continuedFromPrev });
            cur = Math.max(cur + Math.round(sampleRate * 1.0), cut - headOverlap);
            continuedFromPrev = useSplitOverlap;
        }
        if (end - cur >= Math.round(sampleRate * 0.15)) {
            const vStart = Math.max(cur, Math.min(end, voiceStart));
            const vEnd = Math.max(vStart + frameSize, Math.min(end, voiceEnd));
            out.push({ startSample: cur, endSample: end, voiceStartSample: vStart, voiceEndSample: vEnd, continuedFromPrev });
        }
    }
    return out;
}

/** Estimate spoken duration weight of a token, accounting for multi-syllable numbers/currency without delaying trailing-punctuation boundaries. */
export function spokenTokenWeight(rawWord = '') {
    const raw = String(rawWord || '').trim();
    if (!raw) return 2;
    let w = Math.max(2, normWord(raw).length);
    if (/\d/.test(raw)) {
        if (/[$€£%]/.test(raw)) w += 5;
        if (/(?:^|\D)0{6}\b/.test(raw)) w += 6;
        else if (/(?:[,. ]0{3}|000)\b/.test(raw)) w += 5;
        const nonZeroDigits = raw.replace(/[^1-9]/g, '').length;
        w += nonZeroDigits * 2.2;
    }
    return w;
}

const CJK_UNIT_RE = /[\u3040-\u30ff\u3400-\u9fff]/u;
const CJK_PUNCT_RE = /[。！？、，；：,.!?]/;

/** Split text into spoken tokens; decomposes spaceless CJK runs into 2-char chunks (breaking after punctuation) for smooth alignment. */
export function tokenizeSpokenUnits(text = '') {
    const rawToks = String(text || '').trim().split(/\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < rawToks.length; i++) {
        const tok = rawToks[i];
        if (!CJK_UNIT_RE.test(tok)) {
            out.push(tok);
            continue;
        }
        const chars = Array.from(tok);
        let buf = '';
        let cjkCount = 0;
        for (let k = 0; k < chars.length; k++) {
            const ch = chars[k];
            buf += ch;
            if (CJK_UNIT_RE.test(ch)) cjkCount++;
            const isEnd = k === chars.length - 1;
            const nextIsPunct = !isEnd && CJK_PUNCT_RE.test(chars[k + 1]);
            if (isEnd || (CJK_PUNCT_RE.test(ch) && buf.trim()) || (cjkCount >= 2 && !nextIsPunct)) {
                out.push(buf);
                buf = '';
                cjkCount = 0;
            }
        }
        if (buf) out.push(buf);
    }
    return out;
}

/** Align words to per-frame Silero speech-probability + syllable RMS density inside [voiceStartSample, voiceEndSample]. */
export function alignWordsToVoiceDensity(
    text = '',
    probs = [],
    { frameSize = 512, sampleRate = 16000, segStartSec = 0, voiceStartSample = 0, voiceEndSample = 0, pcm = null } = {}
) {
    const toks = tokenizeSpokenUnits(text);
    if (!toks.length) return [];
    const vStart = Math.max(0, Number(voiceStartSample) || 0);
    const vEnd = Math.max(vStart + Math.round(sampleRate * 0.12), Number(voiceEndSample) || vStart);
    const wordWeights = toks.map(w => spokenTokenWeight(w));
    const totalWordWeight = wordWeights.reduce((sum, w) => sum + w, 0) || toks.length;

    const firstFrame = Math.floor(vStart / frameSize);
    const lastFrame = Math.max(firstFrame, Math.floor(Math.max(vStart, vEnd - 1) / frameSize));
    const hasProbs = probs && typeof probs.length === 'number' && probs.length > firstFrame;
    const hasPcm = Boolean(pcm && typeof pcm.length === 'number' && pcm.length > vStart);

    const frameStats = [];
    const nonZeroRms = [];
    for (let f = firstFrame; f <= lastFrame; f++) {
        const fStart = Math.max(vStart, f * frameSize);
        const fEnd = Math.min(vEnd, (f + 1) * frameSize);
        if (fEnd <= fStart) continue;
        const p = hasProbs && f < probs.length ? (Number(probs[f]) || 0) : 0.6;
        let rms = 0;
        if (hasPcm && fEnd <= pcm.length) {
            let sq = 0;
            for (let s = fStart; s < fEnd; s++) {
                const val = pcm[s];
                sq += val * val;
            }
            rms = Math.sqrt(sq / (fEnd - fStart));
            if (rms > 1e-4) nonZeroRms.push(rms);
        }
        frameStats.push({ fStart, fEnd, p, rms });
    }

    let refRms = 0;
    if (nonZeroRms.length >= 2) {
        const sortedRms = nonZeroRms.slice().sort((a, b) => a - b);
        refRms = sortedRms[Math.min(sortedRms.length - 1, Math.floor(sortedRms.length * 0.9))];
    }
    const useRms = refRms > 0.002;

    const weights = [];
    let cumW = 0;
    for (let i = 0; i < frameStats.length; i++) {
        const { fStart, fEnd, p, rms } = frameStats[i];
        const overlapFrac = (fEnd - fStart) / frameSize;
        let density;
        if (hasProbs && p < 0.11) {
            density = 0.004;
        } else {
            const pTerm = Math.pow(Math.max(0.04, p - 0.07), 1.25);
            const rmsMod = useRms ? (0.6 + 0.4 * Math.min(1.5, rms / refRms)) : 1;
            density = pTerm * rmsMod;
        }
        const w = density * overlapFrac;
        cumW += w;
        weights.push({ startSample: fStart, endSample: fEnd, cumStart: cumW - w, cumEnd: cumW });
    }

    const sampleAtFrac = frac => {
        if (!weights.length || cumW <= 0) return vStart + (vEnd - vStart) * frac;
        const target = Math.max(0, Math.min(cumW, frac * cumW));
        let lo = 0;
        let hi = weights.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (weights[mid].cumEnd < target) lo = mid + 1;
            else hi = mid;
        }
        const bin = weights[lo];
        const span = Math.max(1e-6, bin.cumEnd - bin.cumStart);
        const innerFrac = Math.max(0, Math.min(1, (target - bin.cumStart) / span));
        return bin.startSample + (bin.endSample - bin.startSample) * innerFrac;
    };

    const out = [];
    let acc = 0;
    for (let i = 0; i < toks.length; i++) {
        const ww = wordWeights[i];
        const sSample = sampleAtFrac(acc / totalWordWeight);
        acc += ww;
        const eSample = sampleAtFrac(acc / totalWordWeight);
        const s = +(segStartSec + sSample / sampleRate).toFixed(2);
        const e = +Math.max(s + 0.04, segStartSec + eSample / sampleRate).toFixed(2);
        out.push({ w: toks[i], s, e });
    }
    return out;
}

/** Map source acoustic word timings proportionally onto targetText (including translations). */
export function projectWordTimingsToText(sourceWords = [], targetText = '', fallbackStartSec = 0, fallbackEndSec = 0) {
    const outToks = tokenizeSpokenUnits(targetText);
    if (!outToks.length) return [];
    const sList = Array.isArray(sourceWords) ? sourceWords.filter(w => w && Number.isFinite(Number(w.s))) : [];
    if (sList.length === outToks.length && sList.every((w, i) => w.w === outToks[i])) {
        return sList.map(w => ({ w: w.w, s: +Number(w.s).toFixed(2), e: +Math.max(Number(w.s) + 0.04, Number(w.e) || Number(w.s) + 0.1).toFixed(2) }));
    }

    const outWeights = outToks.map(w => spokenTokenWeight(w));
    const totalOutWeight = outWeights.reduce((sum, w) => sum + w, 0) || outToks.length;
    if (!sList.length) {
        const baseS = Math.max(0, Number(fallbackStartSec) || 0);
        const baseE = Math.max(baseS + 0.1, Number(fallbackEndSec) || baseS + 1);
        const out = [];
        let acc = 0;
        for (let i = 0; i < outToks.length; i++) {
            const ww = outWeights[i];
            const s = +(baseS + (baseE - baseS) * (acc / totalOutWeight)).toFixed(2);
            acc += ww;
            const e = +Math.max(s + 0.04, baseS + (baseE - baseS) * (acc / totalOutWeight)).toFixed(2);
            out.push({ w: outToks[i], s, e });
        }
        return out;
    }

    const srcWeights = sList.map(w => spokenTokenWeight(w.w));
    const totalSrcW = srcWeights.reduce((a, b) => a + b, 0) || sList.length;
    const srcCumEnds = [];
    let cAcc = 0;
    for (let i = 0; i < srcWeights.length; i++) {
        cAcc += srcWeights[i];
        srcCumEnds.push(cAcc / totalSrcW);
    }

    const timeAtFrac = frac => {
        const f = Math.max(0, Math.min(1, frac));
        let idx = srcCumEnds.findIndex(x => x >= f);
        if (idx < 0) idx = sList.length - 1;
        const prevFrac = idx > 0 ? srcCumEnds[idx - 1] : 0;
        const curFrac = srcCumEnds[idx];
        const inner = (f - prevFrac) / Math.max(1e-6, curFrac - prevFrac);
        const s0 = Number(sList[idx].s) || 0;
        const e0 = Math.max(s0 + 0.04, Number(sList[idx].e) || s0 + 0.1);
        return s0 + (e0 - s0) * Math.max(0, Math.min(1, inner));
    };

    const out = [];
    let acc = 0;
    for (let i = 0; i < outToks.length; i++) {
        const ww = outWeights[i];
        const s = +timeAtFrac(acc / totalOutWeight).toFixed(2);
        acc += ww;
        const e = +Math.max(s + 0.04, timeAtFrac(acc / totalOutWeight)).toFixed(2);
        out.push({ w: outToks[i], s, e });
    }
    return out;
}

/** Group word-timed Parakeet output into clause spans at punctuation, >=0.28s pauses, or ~56 chars, keeping word timings. */
export function splitParakeetWordsToSpans(words, fallbackText, absStartSec, absEndSec, expectedLang = '') {
    const startBase = Number(absStartSec) || 0;
    const endLimit = Number.isFinite(Number(absEndSec)) ? Number(absEndSec) : startBase;
    if (!Array.isArray(words) || !words.length) {
        const clean = filterWhisperText(fallbackText, expectedLang);
        return clean ? [{ startSec: +startBase.toFixed(2), endSec: +endLimit.toFixed(2), text: clean }] : [];
    }

    const groups = [];
    let curItems = [];
    let curCharLen = 0;
    let groupStart = null;
    let prevWordEnd = 0;

    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const tok = String(w?.text || '').trim();
        if (!tok) continue;
        const wStart = Number.isFinite(Number(w?.start_time)) ? Number(w.start_time) : prevWordEnd;
        const wEnd = Number.isFinite(Number(w?.end_time)) ? Math.max(wStart, Number(w.end_time)) : wStart;

        if (curItems.length >= 3 && (wStart - prevWordEnd >= 0.28 || curCharLen >= 56)) {
            groups.push({ items: curItems, start: groupStart ?? 0, end: prevWordEnd });
            curItems = [];
            curCharLen = 0;
            groupStart = null;
        }

        if (groupStart === null) groupStart = wStart;
        curItems.push({ tok, start: wStart, end: wEnd });
        curCharLen += (curItems.length > 1 ? 1 : 0) + tok.length;
        prevWordEnd = wEnd;

        if (/[.!?…]["')\]»]*$/u.test(tok)) {
            groups.push({ items: curItems, start: groupStart, end: wEnd });
            curItems = [];
            curCharLen = 0;
            groupStart = null;
        }
    }
    if (curItems.length) {
        groups.push({ items: curItems, start: groupStart ?? 0, end: prevWordEnd });
    }

    const out = [];
    for (let i = 0; i < groups.length; i++) {
        const g = groups[i];
        const rawGroupText = g.items.map(it => it.tok).join(' ');
        const clean = filterWhisperText(rawGroupText, expectedLang);
        if (!clean) continue;
        const s = +(startBase + Math.max(0, g.start)).toFixed(2);
        const rawE = +(startBase + Math.max(g.start, g.end)).toFixed(2);
        const e = +Math.min(Math.max(s + 0.05, endLimit), Math.max(s + 0.05, rawE)).toFixed(2);
        const wordTimings = g.items.map(it => ({
            w: it.tok,
            s: +(startBase + Math.max(0, it.start)).toFixed(2),
            e: +Math.max(startBase + Math.max(0, it.start) + 0.04, startBase + Math.max(it.start, it.end)).toFixed(2)
        }));
        out.push({ startSec: s, endSec: e, text: clean, words: projectWordTimingsToText(wordTimings, clean, s, e) });
    }
    if (out.length) return out;
    const cleanFallback = filterWhisperText(fallbackText, expectedLang);
    return cleanFallback ? [{ startSec: +startBase.toFixed(2), endSec: +endLimit.toFixed(2), text: cleanFallback }] : [];
}
