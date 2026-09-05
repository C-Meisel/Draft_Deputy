(function () {
  window.App = window.App || {};

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // Tiers run 1..16+ across the whole ranking sheet, but only ~8 are
  // visually distinguishable at a glance, so the color cycles every 8
  // tiers rather than trying to give every tier its own unique hue.
  function tierColorIndex(tier) {
    const n = Number(tier);
    if (!Number.isFinite(n) || n >= 90) return null; // sentinel for "no tier data"
    return ((Math.trunc(n) - 1) % 8 + 8) % 8;
  }

  // ECR vs ADP: positive = undervalued (green), negative = overvalued (red).
  // Most players fall within +/-20, so the ramp reaches full strength by
  // then; a sqrt curve gets there quickly and tapers as it approaches the
  // cap, and anything past it (rare -300-style outliers from missing ADP
  // data) just holds at max saturation instead of stretching the scale.
  const ECR_CAP = 20;
  function ecrGradientVars(value) {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n) || n === 0) return null;
    const ratio = Math.sqrt(Math.min(Math.abs(n), ECR_CAP) / ECR_CAP);
    const pct = Math.round(20 + ratio * 48); // 20%..68% mix toward the hue
    const hue = n > 0 ? '#1e8449' : '#c0392b';
    return { hue, pct };
  }

  // Windows-1252 0x80-0x9F range (the part that differs from Latin-1) —
  // RTF's \'hh escape encodes bytes in this codepage, most commonly for
  // smart quotes/dashes/ellipses that TextEdit et al. insert automatically.
  const CP1252_HIGH = {
    0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„',
    0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ',
    0x89: '‰', 0x8A: 'Š', 0x8B: '‹', 0x8C: 'Œ',
    0x8E: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“',
    0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—',
    0x98: '˜', 0x99: '™', 0x9A: 'š', 0x9B: '›',
    0x9C: 'œ', 0x9E: 'ž', 0x9F: 'Ÿ',
  };

  // RTF-destination groups whose contents are never visible document text
  // (font/color tables, embedded pictures, metadata, ...) — skipped whole.
  const RTF_SKIP_WORDS = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'generator', 'pict', 'object',
    'header', 'footer', 'footnote', 'fldinst', 'themedata', 'colorschememapping',
    'datastore', 'listtable', 'listoverridetable', 'rsidtbl', 'xmlnstbl', 'latentstyles',
  ]);

  // Minimal RTF reader: walks the {group/\controlword} tree, keeps only
  // plain-text runs and paragraph/tab breaks, and drops anything inside a
  // skip-destination group (fonttbl, colortbl, pict, ...) or a \*-marked
  // "if you don't understand this, ignore it" group.
  function rtfToText(rtf) {
    let out = '';
    let i = 0;
    const n = rtf.length;
    let depth = 0;
    let skipDepth = null;
    const ucStack = [1];
    const isAlpha = (c) => c !== undefined && /[a-zA-Z]/.test(c);
    const isDigit = (c) => c !== undefined && /[0-9]/.test(c);

    while (i < n) {
      const c = rtf[i];

      if (c === '{') {
        depth++;
        ucStack.push(ucStack[ucStack.length - 1]);
        let j = i + 1;
        if (rtf[j] === '\\' && rtf[j + 1] === '*') j += 2;
        if (rtf[j] === '\\') {
          let w = '';
          let k = j + 1;
          while (isAlpha(rtf[k])) { w += rtf[k]; k++; }
          if (RTF_SKIP_WORDS.has(w) && skipDepth === null) skipDepth = depth;
        }
        if (rtf[i + 1] === '\\' && rtf[i + 2] === '*' && skipDepth === null) skipDepth = depth;
        i++;
        continue;
      }

      if (c === '}') {
        if (skipDepth === depth) skipDepth = null;
        ucStack.pop();
        depth = Math.max(0, depth - 1);
        i++;
        continue;
      }

      if (c === '\\') {
        i++;
        const next = rtf[i];

        if (next === '\\' || next === '{' || next === '}') {
          if (skipDepth === null) out += next;
          i++;
          continue;
        }

        if (next === "'") {
          i++;
          const hex = rtf.substr(i, 2);
          i += 2;
          if (skipDepth === null) {
            const code = parseInt(hex, 16);
            out += CP1252_HIGH[code] || String.fromCharCode(code);
          }
          continue;
        }

        if (next === '\n' || next === '\r') { i++; continue; }

        if (isAlpha(next)) {
          let word = '';
          while (isAlpha(rtf[i])) { word += rtf[i]; i++; }
          let param = '';
          if (rtf[i] === '-') { param += '-'; i++; }
          while (isDigit(rtf[i])) { param += rtf[i]; i++; }
          if (rtf[i] === ' ') i++;

          if (word === 'par' || word === 'line') {
            if (skipDepth === null) out += '\n';
          } else if (word === 'tab') {
            if (skipDepth === null) out += '\t';
          } else if (word === 'u') {
            if (skipDepth === null) {
              let code = parseInt(param || '0', 10);
              if (code < 0) code += 65536;
              out += String.fromCharCode(code);
            }
            // Skip the \ucN fallback "characters" a reader without \u
            // support would show instead — one logical unit per iteration,
            // whether that's a whole control word, a \'hh escape (4 raw
            // chars), or a single literal character.
            let toSkip = ucStack[ucStack.length - 1];
            while (toSkip > 0 && i < n && rtf[i] !== '{' && rtf[i] !== '}') {
              if (rtf[i] === '\\') {
                i++;
                if (rtf[i] === "'") {
                  i += 3;
                } else if (isAlpha(rtf[i])) {
                  while (isAlpha(rtf[i])) i++;
                  if (rtf[i] === ' ') i++;
                } else {
                  i++;
                }
              } else {
                i++;
              }
              toSkip--;
            }
          } else if (word === 'uc') {
            ucStack[ucStack.length - 1] = parseInt(param || '1', 10);
          }
          continue;
        }

        // Control symbol (non-alpha escape) — handle the common ones,
        // silently drop the rest (page breaks, optional hyphens, ...).
        if (skipDepth === null) {
          if (next === '~') out += ' ';
          else if (next === '_') out += '‑';
        }
        i++;
        continue;
      }

      // Raw CR/LF bytes in the source are just RTF-file formatting, never a
      // real line break (those are always an explicit \par or \line) — so
      // they're insignificant whitespace, same as a space between words.
      if (c === '\r' || c === '\n') { i++; continue; }

      if (skipDepth === null) out += c;
      i++;
    }

    return out.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function looksLikeRtf(text) {
    return /^\s*\{\\rtf/.test(text);
  }

  App.util = {
    escapeHtml, tierColorIndex, ecrGradientVars, rtfToText, looksLikeRtf,
  };
})();
