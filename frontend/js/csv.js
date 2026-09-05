// Hand-rolled CSV parser (RFC4180-ish: quoted fields, embedded commas/newlines,
// "" as an escaped quote) — no dependency needed for FantasyPros exports.
(function () {
  window.App = window.App || {};

  function parseRows(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    let i = 0;
    const len = text.length;

    while (i < len) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i += 1; continue;
        }
        field += ch; i += 1; continue;
      }
      if (ch === '"') { inQuotes = true; i += 1; continue; }
      if (ch === ',') { row.push(field); field = ''; i += 1; continue; }
      if (ch === '\r') { i += 1; continue; }
      if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; i += 1; continue; }
      field += ch; i += 1;
    }
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    return rows.filter((r) => !(r.length === 1 && r[0] === ''));
  }

  // FantasyPros sometimes wraps values in literal stray quote characters
  // beyond normal CSV quoting — strip those too, matching the old
  // Python `.str.strip('"').strip()` cleanup.
  function cleanValue(v) {
    return String(v).trim().replace(/^"+|"+$/g, '').trim();
  }

  function parseCSV(text) {
    const rows = parseRows(text);
    if (rows.length === 0) return [];
    const headers = rows[0].map(cleanValue);
    return rows.slice(1).map((r) => {
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = cleanValue(r[idx] !== undefined ? r[idx] : ''); });
      return obj;
    });
  }

  App.csv = { parseCSV };
})();
