// Minimal Markdown -> HTML renderer for the strategy notepad's Preview
// mode (see ui/strategyView.js). No third-party library — same
// hand-rolled, zero-dependency approach as csv.js/util.js's RTF reader.
// Covers the everyday subset: headers, bold/italic, inline code, fenced
// code blocks, links, block quotes, horizontal rules, ordered/unordered
// lists, and paragraphs (with Markdown's usual hard-break rule: a line
// ending in a trailing backslash or two-plus spaces forces a line break;
// anything else just soft-wraps). Not full CommonMark, but close enough
// for draft strategy notes.
//
// Block-level markers (#, >, -, 1., ```) are detected on the *raw* line —
// HTML-escaping has to happen after that, not before, or a raw ">" is
// already "&gt;" by the time the blockquote check runs and never matches.
// Escaping instead happens per-piece inside renderInline().
(function () {
  window.App = window.App || {};

  // A sentinel character that can never appear in normal text (built via
  // fromCharCode rather than embedded literally, so it stays an unmistakable
  // escape in the source instead of an invisible raw byte) — marks "code
  // span #N goes here" while the bold/italic/link regexes run below, so
  // `**not bold**` inside backticks is left alone.
  const CODE_SENTINEL = String.fromCharCode(0);

  // A single-line item (a list row, a header) has nothing to break to, so
  // a trailing hard-break marker there is just leftover noise — strip it.
  function stripTrailingBreakMarker(line) {
    return line.replace(/\\$/, '').replace(/ {2,}$/, '');
  }

  // Bold/italic/code/link formatting for one raw (unescaped) line.
  function renderInline(rawLine) {
    const codeSpans = [];
    let s = rawLine.replace(/`([^`]+)`/g, (_, code) => {
      codeSpans.push(App.util.escapeHtml(code));
      return `${CODE_SENTINEL}${codeSpans.length - 1}${CODE_SENTINEL}`;
    });

    s = App.util.escapeHtml(s); // sentinel chars aren't in the escape map, so they pass through untouched

    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) =>
      `<a href="${url}" target="_blank" rel="noopener">${text}</a>`);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__(.+?)__/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    s = s.replace(/_([^_]+)_/g, '<em>$1</em>');

    const sentinelPattern = new RegExp(`${CODE_SENTINEL}(\\d+)${CODE_SENTINEL}`, 'g');
    return s.replace(sentinelPattern, (_, i) => `<code>${codeSpans[Number(i)]}</code>`);
  }

  // Joins one paragraph/quote block's buffered raw lines into a single
  // string, honoring Markdown's hard-break rule: a line ending in a
  // trailing backslash or two-plus spaces forces a line break; anything
  // else just soft-wraps (collapses to a single space), same as
  // Obsidian/GitHub.
  function joinBlockLines(lines) {
    return lines.map((line, idx) => {
      const isLast = idx === lines.length - 1;
      const hardBreak = /\\$/.test(line) || / {2,}$/.test(line);
      const rendered = renderInline(stripTrailingBreakMarker(line));
      return isLast ? rendered : rendered + (hardBreak ? '<br>' : ' ');
    }).join('');
  }

  function render(raw) {
    if (!raw || !raw.trim()) return '<p class="markdown-empty">Nothing here yet.</p>';
    const lines = String(raw).replace(/\r\n?/g, '\n').split('\n');

    const out = [];
    let blockType = null; // 'p' | 'ul' | 'ol' | 'quote'
    let buffer = [];
    let inCode = false;
    let codeLines = [];

    function flush() {
      if (blockType && buffer.length) {
        if (blockType === 'p') out.push(`<p>${joinBlockLines(buffer)}</p>`);
        else if (blockType === 'quote') out.push(`<blockquote>${joinBlockLines(buffer)}</blockquote>`);
        else {
          const items = buffer.map((li) => `<li>${renderInline(stripTrailingBreakMarker(li))}</li>`).join('');
          out.push(`<${blockType}>${items}</${blockType}>`);
        }
      }
      blockType = null;
      buffer = [];
    }

    for (const rawLine of lines) {
      if (/^\s*```/.test(rawLine)) {
        if (inCode) {
          out.push(`<pre><code>${App.util.escapeHtml(codeLines.join('\n'))}</code></pre>`);
          codeLines = [];
          inCode = false;
        } else {
          flush();
          inCode = true;
        }
        continue;
      }
      if (inCode) { codeLines.push(rawLine); continue; }

      const trimmed = rawLine.trim();
      let m;

      if (trimmed === '') { flush(); continue; }

      if ((m = trimmed.match(/^(#{1,6})\s+(.*)$/))) {
        flush();
        const level = m[1].length;
        out.push(`<h${level}>${renderInline(m[2])}</h${level}>`);
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        flush();
        out.push('<hr>');
        continue;
      }
      if ((m = trimmed.match(/^>\s?(.*)$/))) {
        if (blockType !== 'quote') flush();
        blockType = 'quote';
        buffer.push(m[1]);
        continue;
      }
      if ((m = trimmed.match(/^[-*+]\s+(.*)$/))) {
        if (blockType !== 'ul') flush();
        blockType = 'ul';
        buffer.push(m[1]);
        continue;
      }
      if ((m = trimmed.match(/^\d+[.)]\s+(.*)$/))) {
        if (blockType !== 'ol') flush();
        blockType = 'ol';
        buffer.push(m[1]);
        continue;
      }

      if (blockType !== 'p') flush();
      blockType = 'p';
      buffer.push(rawLine);
    }
    flush();
    if (inCode) out.push(`<pre><code>${App.util.escapeHtml(codeLines.join('\n'))}</code></pre>`); // unterminated fence — best effort

    return out.join('\n');
  }

  App.markdown = { render };
})();
