// Turns accepted invoices into CSV, text for pasting into Google Sheets, and a real .xlsx file.
export const COLUMNS = [['Supplier','vendor'],['Invoice no.','invoiceNumber'],['Invoice date','invoiceDate','date'],['Due date','dueDate','date'],['Currency','currency'],['Subtotal','subtotal','num'],['Discount','discount','num'],['Shipping','shipping','num'],['Tax','tax','num'],['Total','total','num'],['PO number','poNumber'],['Tax ID','taxId'],['File','file'],['Notes','notes']];
export const ITEM_COLUMNS = [['Supplier','vendor'],['Invoice no.','invoiceNumber'],['Description','description'],['Qty','qty','num'],['Unit price','price','num'],['Amount','amount','num']];
// A supplier name that starts with = would run as a formula in a spreadsheet, so it is stored as text.
export const safe = v => typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v ?? '';
const cell = v => { const s = String(safe(v)); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCsv = (rows, cols = COLUMNS) => '\ufeff' + [cols.map(c => c[0]), ...rows.map(r => cols.map(c => r[c[1]]))].map(r => r.map(cell).join(',')).join('\r\n');
export const toTsv = (rows, cols = COLUMNS) => [cols.map(c => c[0]), ...rows.map(r => cols.map(c => safe(r[c[1]])))].map(r => r.map(v => String(v).replace(/[\t\n\r]+/g, ' ')).join('\t')).join('\n');

const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = i => String.fromCharCode(65 + i);
const serial = iso => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5);
function sheet(rows, cols) {
  const c = (v, i, r, t) => { const ref = col(i) + r; if (v == null || v === '') return ''; if (t === 'num' && Number.isFinite(+v)) return `<c r="${ref}" s="2"><v>${+v}</v></c>`; if (t === 'date' && /^\d{4}-\d\d-\d\d$/.test(v)) return `<c r="${ref}" s="3"><v>${serial(v)}</v></c>`; return `<c r="${ref}" t="inlineStr"${r === 1 ? ' s="1"' : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`; };
  const width = cols.map(([h, k]) => Math.min(44, Math.max(h.length, ...rows.map(r => String(r[k] ?? '').length)) + 3));
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${width.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${cols.map((h, i) => c(h[0], i, 1)).join('')}</row>${rows.map((r, n) => `<row r="${n + 2}">${cols.map((h, i) => c(r[h[1]], i, n + 2, h[2])).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${col(cols.length - 1)}${rows.length + 1}"/></worksheet>`;
}
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const v of b) c = TABLE[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), out = [], dir = []; let at = 0;
  const pack = (sizes, vals) => { const b = new DataView(new ArrayBuffer(sizes.reduce((a, s) => a + s, 0))); let o = 0; sizes.forEach((s, i) => { s === 4 ? b.setUint32(o, vals[i], true) : b.setUint16(o, vals[i], true); o += s; }); return new Uint8Array(b.buffer); };
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), k = crc(d);
    const h = pack([4,2,2,2,2,2,4,4,4,2,2], [0x04034b50,20,0x800,0,0,0x5a21,k,d.length,d.length,n.length,0]);
    dir.push(pack([4,2,2,2,2,2,2,4,4,4,2,2,2,2,2,4,4], [0x02014b50,20,20,0x800,0,0,0x5a21,k,d.length,d.length,n.length,0,0,0,0,0,at]), n);
    out.push(h, n, d); at += h.length + n.length + d.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0);
  const all = [...out, ...dir, pack([4,2,2,2,2,4,4,2], [0x06054b50,0,0,files.length,files.length,size,at,0])], r = new Uint8Array(at + size + 22); let o = 0;
  for (const b of all) { r.set(b, o); o += b.length; } return r;
}
export function toXlsx(rows, items) {
  const ns = 'http://schemas.openxmlformats.org/', rel = ns + 'officeDocument/2006/relationships', H = '<?xml version="1.0" encoding="UTF-8"?>', ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([
    ['[Content_Types].xml', `${H}<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${ct}worksheet+xml"/></Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="Invoices" sheetId="1" r:id="rId1"/><sheet name="Line items" sheetId="2" r:id="rId2"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${H}<styleSheet xmlns="${ns}spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B1F4B"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', sheet(rows, COLUMNS)], ['xl/worksheets/sheet2.xml', sheet(items, ITEM_COLUMNS)]]);
}
