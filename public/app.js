import * as pdfjs from './vendor/pdf.min.js';
import { pdfWords } from './core/pdf.js';
import { extract, parseAmount, parseDate } from './core/extract.js';
import { check, needsReview } from './core/check.js';
import { toCsv, toTsv, toXlsx } from './core/export.js';
import { scanWords } from './core/ocr.js';

const workerUrl = new URL('./vendor/pdf.worker.min.js', import.meta.url).href;
try { pdfjs.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(workerUrl)};`], { type: 'text/javascript' })), { type: 'module' }); } catch { pdfjs.GlobalWorkerOptions.workerSrc = workerUrl; }

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const [k, v] of Object.entries(props.attrs || {})) e.setAttribute(k, v); e.append(...kids.filter(k => k != null)); return e; };
const FIELDS = [['vendor', 'Supplier', 'wide'], ['invoiceNumber', 'Invoice no.'], ['poNumber', 'PO number'], ['invoiceDate', 'Invoice date', 'date'], ['dueDate', 'Due date', 'date'], ['currency', 'Currency'], ['subtotal', 'Subtotal', 'num'], ['discount', 'Discount', 'num'], ['shipping', 'Shipping', 'num'], ['tax', 'Tax', 'num'], ['total', 'Total', 'num'], ['taxId', 'Tax ID', 'wide']];
const SAMPLES = ['kembara-packaging', 'northgate-print', 'tanjung-freight-wrong-total', 'lindqvist-braun', 'copperline-studio', 'kembara-packaging-resent', 'ironbridge-fixings-two-pages', 'mawar-cleaning-scan'];
const MAX = 20 * 1024 * 1024;
let docs = [], current = null, filter = 'all', nextId = 1, server = {}, busy = Promise.resolve(), run = 0;
const money = n => n == null || n === '' ? '' : Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const say = t => { $('msg').textContent = t; };

/* Reading */
function addFiles(files, { sample = false } = {}) {
  for (const f of files) {
    const d = { id: nextId++, name: f.name, state: 'reading', step: 'Waiting', values: {}, boxes: {}, items: [], meta: {}, checks: [], choice: null, pages: [], file: f, run };
    docs.push(d); current ??= d.id;
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(f.name)) { d.state = 'failed'; d.error = 'This is not a PDF or a picture.'; continue; }
    if (f.size > MAX) { d.state = 'failed'; d.error = 'This file is over 20 MB.'; continue; }
    busy = busy.then(() => d.run === run ? read(d) : null);
  }
  if (!sample && files.length) current = docs.at(-files.length).id;
  draw();
}
async function read(d) {
  try {
    d.step = 'Reading'; drawQueue();
    let words = []; const tilt = {}, scan = async (c, k, p) => { const s = await scanWords(c, k, p, step(d)); tilt[p] = s.tilt; words.push(...s.words); };
    if (/\.pdf$/i.test(d.name)) {
      d.pdf = await pdfjs.getDocument({ data: new Uint8Array(await d.file.arrayBuffer()), verbosity: 0 }).promise;
      const r = await pdfWords(d.pdf); words = r.words; d.pages = r.pages;
      if (words.map(w => w.s).join('').length < 40) {
        words = []; d.meta.source = 'scan';
        for (let p = 1; p <= Math.min(d.pdf.numPages, 5); p++) { const c = await paint(d, p, 2.6); await scan(c, 2.6, p); }
      }
    } else {
      const bmp = await createImageBitmap(d.file), k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = bmp.width * k; c.height = bmp.height * k; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      const scale = c.width / 595; d.pages = [{ w: 595, h: c.height / scale }]; d.image = c; d.meta.source = 'scan'; await scan(c, scale, 1);
    }
    const r = extract(words);
    for (const [k, f] of Object.entries(r.fields)) { d.values[k] = f.value; if (f.box) d.boxes[k] = { ...f.box, y: f.box.y + (tilt[f.box.page] || 0) * (f.box.x + f.box.w / 2) }; }
    d.items = r.items; d.meta.kind = r.kind; d.meta.currencyAssumed = r.currencyAssumed; d.meta.dateAmbiguous = r.dateAmbiguous; d.state = 'done';
    if (!words.length) { d.state = 'failed'; d.error = 'No text could be read from this file.'; }
  } catch (e) { d.state = 'failed'; d.error = e?.name === 'PasswordException' ? 'This PDF has a password. Save a copy without one and add it again.' : /InvalidPDF/.test(e?.name) ? 'This file could not be opened. It may be damaged.' : d.meta.source === 'scan' ? e.message : 'This file could not be opened. ' + (e?.message || ''); }
  if (d.run === run) draw(d.id !== current);
}
const step = d => m => { if (m.status === 'recognizing text') { d.step = `Reading scan ${Math.round(m.progress * 100)}%`; drawQueue(); } };
async function paint(d, p, scale) { const page = await d.pdf.getPage(p), vp = page.getViewport({ scale }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: vp }).promise; return c; }

/* Checking. An invoice is only compared with the ones added before it, so the first copy stays good. */
function recheck() {
  const seen = [];
  for (const d of docs) { if (d.state !== 'done') continue; d.checks = check(d.values, d.items, seen, d.meta); d.review = needsReview(d.checks); if (d.choice !== 'skip') seen.push({ id: d.id, name: d.name, values: d.values }); }
}
const status = d => d.state !== 'done' ? d.state : d.choice === 'skip' ? 'skipped' : d.choice === 'accept' || !d.review ? 'ready' : 'review';
const rows = () => docs.filter(d => status(d) === 'ready').map(d => ({ ...d.values, file: d.name, notes: d.review ? 'Approved by hand: ' + d.checks.filter(c => c.level === 'stop' || c.level === 'warn').map(c => c.text).join(' ') : d.edited ? 'Edited by hand' : '', items: d.items }));
const itemRows = () => rows().flatMap(r => r.items.map(i => ({ vendor: r.vendor, invoiceNumber: r.invoiceNumber, ...i })));

/* Drawing */
function draw(keep) { recheck(); drawTabs(); drawQueue(); if (!keep) { drawPage(); drawForm(); } drawTable(); }
function drawTabs() {
  const n = s => docs.filter(d => status(d) === s).length, failed = n('failed'), sk = n('skipped');
  const T = [['all', 'All', docs.length], ['review', 'Needs review', n('review') + failed], ['ready', 'In the sheet', n('ready')], ...(sk ? [['skipped', 'Left out', sk]] : [])];
  if (!T.some(t => t[0] === filter)) filter = 'all';
  $('tabs').replaceChildren(...T.map(([k, t, c]) => el('button', { textContent: `${t} ${c}`, onclick: () => { filter = k; const l = shown(); if (l.length && !l.some(d => d.id === current)) current = l[0].id; draw(); }, attrs: { 'aria-pressed': filter === k } })));
}
const shown = () => docs.filter(d => filter === 'all' || status(d) === filter || (filter === 'review' && d.state === 'failed'));
function drawQueue() {
  $('queue').hidden = !docs.length;
  $('queue').replaceChildren(...shown().map(d => { const s = status(d), t = { reading: d.step, failed: 'Could not read', skipped: 'Left out', ready: 'In the sheet', review: 'Needs review' }[s];
    return el('button', { onclick: () => { current = d.id; draw(); }, attrs: { 'aria-current': d.id === current } }, el('b', { textContent: d.values.vendor || d.name }), el('span', { textContent: d.values.total != null ? `${d.values.currency || ''} ${money(d.values.total)}` : d.name }), el('span', { textContent: t, className: s === 'review' || s === 'failed' ? 'r' : '' })); }));
  const on = $('queue').querySelector('[aria-current=true]'), q = $('queue'); if (on && (on.offsetLeft < q.scrollLeft || on.offsetLeft + on.offsetWidth > q.scrollLeft + q.clientWidth)) q.scrollLeft = on.offsetLeft - q.offsetLeft - 8;
}
let painting = 0;
async function drawPage() {
  const host = $('page'), d = docs.find(d => d.id === current), me = ++painting; host.hidden = !d;
  if (!d) return host.replaceChildren(); if (!d.pdf && !d.image) return host.replaceChildren(el('p', { textContent: d.error || 'Reading the page…' }));
  const n = d.image ? 1 : Math.min(d.pdf.numPages, 20), out = [];
  for (let p = 1; p <= n; p++) {
    const c = d.image ? Object.assign(document.createElement('canvas'), { width: d.image.width, height: d.image.height }) : await paint(d, p, 1.7);
    if (d.image) c.getContext('2d').drawImage(d.image, 0, 0); if (me !== painting) return;
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Page ${p} of ${d.name}`); const s = el('div', { className: 'sheet' }, c), z = d.pages[p - 1];
    for (const [k, label] of FIELDS) { const b = d.boxes[k]; if (!b || b.page !== p || !z) continue; const e = el('button', { className: 'box' + (bad(d, k) ? ' bad' : ''), title: label, onclick: () => $('f-' + k)?.focus(), attrs: { 'data-k': k, 'aria-label': 'Go to ' + label } });
      e.style.cssText = `left:${(b.x - 3) / z.w * 100}%;top:${(b.y - 3) / z.h * 100}%;width:${(b.w + 6) / z.w * 100}%;height:${(b.h + 6) / z.h * 100}%`; s.append(e); }
    out.push(s);
  }
  host.replaceChildren(...out); host.scrollTop = 0;
}
const bad = (d, k) => d.checks.some(c => c.field === k && (c.level === 'stop' || c.level === 'warn'));
const light = (k, on) => document.querySelectorAll('.box').forEach(b => { const hit = b.dataset.k === k && on; b.classList.toggle('on', hit); if (hit) { const h = $('page'), r = b.getBoundingClientRect(), q = h.getBoundingClientRect(); if (r.top < q.top || r.bottom > q.bottom) h.scrollTop += r.top - q.top - 80; } });
function drawForm() {
  const host = $('form'), d = docs.find(d => d.id === current);
  if (!d) return host.replaceChildren(el('div', { className: 'empty' }, el('h2', { textContent: 'No invoices yet' }), el('p', { textContent: 'Add your own, or reload the samples.' })));
  const top = [el('h2', { textContent: d.values.vendor || d.name }), el('p', { className: 'sub', textContent: d.name })];
  if (d.state !== 'done') return host.replaceChildren(...top, el('p', { textContent: d.state === 'failed' ? d.error : 'Reading…' }), d.state === 'failed' ? el('div', { className: 'go' }, el('button', { textContent: 'Remove', onclick: () => remove(d) })) : null);
  const s = status(d), list = el('ul', { className: 'checks' }), go = el('div', { className: 'go' });
  const paintChecks = () => { const o = { stop: 0, warn: 1, note: 2, ok: 3 }; list.replaceChildren(...[...d.checks].sort((a, b) => o[a.level] - o[b.level]).map(c => el('li', { className: c.level, textContent: c.text }))); for (const [k] of FIELDS) { $('f-' + k)?.classList.toggle('bad', bad(d, k)); document.querySelector(`.box[data-k=${k}]`)?.classList.toggle('bad', bad(d, k)); } };
  const paintGo = () => { const s = status(d), b = (t, c, main) => el('button', { textContent: t, className: main ? 'main' : '', onclick: () => { d.choice = c; const next = c === 'accept' || c === 'skip' ? docs.find(o => status(o) === 'review' && o.id !== d.id) : null; if (next && filter !== 'ready') current = next.id; draw(); } });
    go.replaceChildren(...(s === 'review' ? [b(d.checks.some(c => c.level === 'stop') ? 'Approve anyway' : 'Approve', 'accept', true), b('Leave out', 'skip')] : s === 'skipped' ? [b('Put it back', null)] : [b('Leave out', 'skip'), d.choice === 'accept' ? b('Undo approval', null) : null]).filter(Boolean), ...(server.ai ? [el('button', { textContent: 'Read again with AI', onclick: e => aiRead(d, e.target) })] : [])); };
  const changed = () => { d.edited = true; recheck(); paintChecks(); paintGo(); drawTabs(); drawQueue(); drawTable(); };
  const form = el('div', { className: 'fields' }, ...FIELDS.map(([k, label, kind]) => { const i = el('input', { id: 'f-' + k, value: kind === 'num' ? money(d.values[k]) : d.values[k] ?? '', type: kind === 'date' ? 'date' : 'text', inputMode: kind === 'num' ? 'decimal' : 'text', autocomplete: 'off' });
    i.onfocus = () => light(k, true); i.onblur = () => light(k, false);
    i.onchange = () => { const v = i.value.trim(); d.values[k] = !v ? null : kind === 'num' ? parseAmount(v) : k === 'currency' ? v.toUpperCase() : v; if (kind === 'num') i.value = money(d.values[k]); if (k === 'currency') { i.value = d.values[k] || ''; d.meta.currencyAssumed = false; } if (kind === 'date') d.meta.dateAmbiguous = false; changed(); };
    return el('label', { className: kind === 'wide' ? 'wide' : '' }, label, i); }));
  const items = el('div'), drawItems = () => items.replaceChildren(...(d.items.length ? [el('div', { className: 'item' }, ...['Description', 'Qty', 'Price', 'Amount'].map(t => el('span', { textContent: t })))] : []), ...d.items.map((it, n) => el('div', { className: 'item' }, ...['description', 'qty', 'price', 'amount'].map(k => el('input', { value: k === 'description' ? it[k] : it[k] ?? '', attrs: { 'aria-label': `${k}, line ${n + 1}` }, onchange: e => { it[k] = k === 'description' ? e.target.value : parseAmount(e.target.value); changed(); } })))), el('button', { textContent: 'Add a line', onclick: () => { d.items.push({ description: '', qty: 1, price: null, amount: null }); drawItems(); } }));
  drawItems(); host.replaceChildren(...top, list, go, form, el('details', {}, el('summary', { textContent: `Line items (${d.items.length})` }), items)); paintChecks(); paintGo(); host.scrollTop = 0;
}
function remove(d) { docs = docs.filter(o => o !== d); current = docs[0]?.id ?? null; draw(); }
function drawTable() {
  const r = rows(), wait = docs.filter(d => status(d) === 'review').length, C = [['Supplier', 'vendor'], ['Invoice no.', 'invoiceNumber'], ['Invoice date', 'invoiceDate'], ['Due date', 'dueDate'], ['Currency', 'currency'], ['Subtotal', 'subtotal', 1], ...[['Discount', 'discount', 1], ['Shipping', 'shipping', 1]].filter(c => r.some(v => v[c[1]])), ['Tax', 'tax', 1], ['Total', 'total', 1], ['PO number', 'poNumber'], ['Notes', 'notes']];
  $('count').textContent = `${r.length} ${r.length === 1 ? 'invoice' : 'invoices'}, ${itemRows().length} line items${wait ? `. ${wait} waiting for review.` : '.'}`;
  $('table').hidden = !r.length;
  $('table').replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, ...C.map(c => el('th', { textContent: c[0], className: c[2] ? 'n' : '' })))), el('tbody', {}, ...r.map(v => el('tr', {}, ...C.map(c => el('td', { textContent: c[2] ? money(v[c[1]]) : v[c[1]] ?? '', className: c[2] ? 'n' : '' })))))));
  const by = {}; r.forEach(v => { if (v.total != null) by[v.currency || '?'] = (by[v.currency || '?'] || 0) + v.total; });
  $('sums').replaceChildren(...Object.entries(by).map(([c, n]) => el('div', {}, el('b', { textContent: money(n) }), ' ' + c)));
  for (const b of ['xlsx', 'csv', 'copy', 'send']) $(b).disabled = !r.length;
}

/* Getting the data out */
let downloads = null; const hosted = typeof window.claude?.use === 'function';
if (hosted) { $('xlsx').hidden = $('csv').hidden = true; window.claude.use('downloads').then(d => { downloads = d; if (d) $('xlsx').hidden = $('csv').hidden = false; }).catch(() => {}); }
async function save(name, data, type) {
  try { if (hosted) await downloads.save({ filename: name, data: new Blob([data], { type }) }); else { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } say(`${name} saved.`); }
  catch { say('The download did not go through. Copy for Google Sheets still works.'); }
}
$('xlsx').onclick = () => save('invoices.xlsx', toXlsx(rows(), itemRows()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
$('csv').onclick = () => save('invoices.csv', toCsv(rows()), 'text/csv');
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(toTsv(rows())); say('Copied. Click cell A1 in Google Sheets and paste.'); } catch { say('The browser blocked copying.'); } };
const post = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-key': $('appkey').value }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The server did not answer.'); return j; };
$('send').onclick = async e => { e.target.disabled = true; say('Sending…'); try { const r = await post('api/send', { rows: rows() }); say(`${r.added} added to your Google Sheet.${r.duplicates ? ` ${r.duplicates} already there, so not added again.` : ''}`); } catch (x) { say(x.message); } e.target.disabled = false; };
async function aiRead(d, b) {
  b.disabled = true; b.textContent = 'Reading…';
  try { const buf = new Uint8Array(await d.file.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768)); const r = await post('api/ai', { file: btoa(s), type: d.pdf ? 'application/pdf' : d.file.type }); d.values = r.values; d.items = r.items; d.boxes = {}; d.meta = { source: 'ai' }; d.choice = null; draw(); }
  catch (x) { say(x.message); b.disabled = false; b.textContent = 'Read again with AI'; }
}

/* Start */
async function loadSamples() { reset(); const mine = run; const fs = await Promise.all(SAMPLES.map(async n => { const r = await fetch(new URL(`./samples/${n}.pdf`, import.meta.url)); if (!r.ok) throw new Error(n); return new File([await r.blob()], n + '.pdf', { type: 'application/pdf' }); })).catch(() => []); if (mine === run) { addFiles(fs, { sample: true }); current = docs[2]?.id ?? null; draw(); if (!fs.length) say('The samples did not load. You can still add your own.'); } }
function reset() { run++; docs.forEach(d => d.pdf?.loadingTask?.destroy?.()); docs = []; current = null; filter = 'all'; say(''); draw(); }
$('add').onclick = () => $('file').click(); $('file').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
$('samples').onclick = loadSamples; $('clear').onclick = reset;
let depth = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { depth++; document.body.classList.add('drag'); } }); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('drag'); } }); addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 0; document.body.classList.remove('drag'); addFiles([...e.dataTransfer.files]); });
if (!hosted) fetch('api/status').then(r => r.ok ? r.json() : {}).then(s => { server = s; $('send').hidden = !s.sheet; $('key').hidden = !(s.sheet || s.ai); if (s.sheet || s.ai) $('where').textContent = 'Files are read on this device. They are uploaded only if you press Read again with AI.'; draw(); }).catch(() => {});
loadSamples();
