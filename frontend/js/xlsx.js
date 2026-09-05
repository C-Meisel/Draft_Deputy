// Minimal, dependency-free .xlsx (OOXML) writer — just enough to turn
// [{name, rows: [[cell, cell, ...], ...]}] into a real multi-sheet Excel
// workbook Blob. No build step/CDN available to this app, so this hand-rolls
// the handful of XML parts + an uncompressed (store-method) zip container
// rather than pulling in a library. Cell values: numbers render as numbers,
// everything else renders as inline text (no shared-strings table needed).
(function () {
  window.App = window.App || {};

  function escapeXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function colLetter(idx) { // 0-based column index -> "A", "B", ..., "AA", ...
    let n = idx + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function cellXml(value, row, colIdx) {
    const ref = `${colLetter(colIdx)}${row}`;
    if (value === null || value === undefined || value === '') return `<c r="${ref}"/>`;
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  }

  function sheetXml(rows) {
    const body = rows.map((row, rIdx) => {
      const r = rIdx + 1;
      const cells = row.map((val, cIdx) => cellXml(val, r, cIdx)).join('');
      return `<row r="${r}">${cells}</row>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
      + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
      + `<sheetData>${body}</sheetData></worksheet>`;
  }

  function workbookXml(sheetNames) {
    const sheets = sheetNames.map((name, i) =>
      `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
      + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" `
      + `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
      + `<sheets>${sheets}</sheets></workbook>`;
  }

  function workbookRelsXml(sheetCount) {
    const rels = [];
    for (let i = 1; i <= sheetCount; i++) {
      rels.push(`<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`);
    }
    rels.push(`<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
      + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
  }

  function contentTypesXml(sheetCount) {
    const overrides = [];
    for (let i = 1; i <= sheetCount; i++) {
      overrides.push(`<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    }
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
      + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
      + `<Default Extension="xml" ContentType="application/xml"/>`
      + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
      + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
      + overrides.join('') + `</Types>`;
  }

  const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
    + `</Relationships>`;

  // Bare-bones default style — Excel expects xl/styles.xml to exist even
  // when nothing gets a custom format; omitting it can trigger a "we found
  // a problem with some content" repair prompt on open.
  const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
    + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>`
    + `<fills count="1"><fill><patternFill patternType="none"/></fill></fills>`
    + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
    + `<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>`
    + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>`
    + `</styleSheet>`;

  // ── ZIP container (store/no-compression — an xlsx doesn't require
  // deflate, and skipping it avoids needing a compression implementation) ──

  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function byteWriter() {
    const chunks = [];
    let length = 0;
    return {
      pushBytes(u8) { chunks.push(u8); length += u8.length; },
      u16(n) { this.pushBytes(new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF])); },
      u32(n) { this.pushBytes(new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF])); },
      bytes() {
        const out = new Uint8Array(length);
        let off = 0;
        for (const c of chunks) { out.set(c, off); off += c.length; }
        return out;
      },
    };
  }

  function concatAll(chunks) {
    let total = 0;
    for (const c of chunks) total += c.length;
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return out;
  }

  // files: [{name, data: Uint8Array}]
  function buildZip(files) {
    const encoder = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;
    const MSDOS_DATE = 0x21; // 1980-01-01 — arbitrary but valid, nobody reads it

    for (const file of files) {
      const nameBytes = encoder.encode(file.name);
      const data = file.data;
      const crc = crc32(data);
      const size = data.length;

      const lh = byteWriter();
      lh.u32(0x04034b50); lh.u16(20); lh.u16(0); lh.u16(0); lh.u16(0); lh.u16(MSDOS_DATE);
      lh.u32(crc); lh.u32(size); lh.u32(size); lh.u16(nameBytes.length); lh.u16(0);
      lh.pushBytes(nameBytes);
      const localHeader = lh.bytes();

      const localOffset = offset;
      localChunks.push(localHeader, data);
      offset += localHeader.length + data.length;

      const ch = byteWriter();
      ch.u32(0x02014b50); ch.u16(20); ch.u16(20); ch.u16(0); ch.u16(0); ch.u16(0); ch.u16(MSDOS_DATE);
      ch.u32(crc); ch.u32(size); ch.u32(size); ch.u16(nameBytes.length); ch.u16(0); ch.u16(0);
      ch.u16(0); ch.u16(0); ch.u32(0); ch.u32(localOffset);
      ch.pushBytes(nameBytes);
      centralChunks.push(ch.bytes());
    }

    const centralDir = concatAll(centralChunks);
    const centralOffset = offset;

    const eocd = byteWriter();
    eocd.u32(0x06054b50); eocd.u16(0); eocd.u16(0);
    eocd.u16(files.length); eocd.u16(files.length);
    eocd.u32(centralDir.length); eocd.u32(centralOffset); eocd.u16(0);

    return concatAll([...localChunks, centralDir, eocd.bytes()]);
  }

  // sheets: [{name, rows: [[cell, ...], ...]}] — first row is treated as
  // the header purely by convention of the caller; nothing here special-cases it.
  function build(sheets) {
    const encoder = new TextEncoder();
    const files = [
      { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml(sheets.length)) },
      { name: '_rels/.rels', data: encoder.encode(ROOT_RELS_XML) },
      { name: 'xl/workbook.xml', data: encoder.encode(workbookXml(sheets.map((s) => s.name))) },
      { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml(sheets.length)) },
      { name: 'xl/styles.xml', data: encoder.encode(STYLES_XML) },
    ];
    sheets.forEach((s, i) => {
      files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: encoder.encode(sheetXml(s.rows)) });
    });
    const zipBytes = buildZip(files);
    return new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  App.xlsx = { build };
})();
