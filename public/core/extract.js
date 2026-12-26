// Reads an invoice from positioned text. No AI and no network: the same input always gives the same answer.
// Input: [{ s, x, y, w, h, page }] with y measured down from the top of the page.
// Output: { fields: { name: { value, raw, box } }, items: [...], currencyAssumed, dateAmbiguous }

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const SYMBOLS = [[/S\$|\bSGD\b/, 'SGD'], [/A\$|\bAUD\b/, 'AUD'], [/C\$|\bCAD\b/, 'CAD'], [/\bUSD\b|US\$/, 'USD'], [/£|\bGBP\b/, 'GBP'], [/€|\bEUR\b/, 'EUR'],
  ...'QAR KWD BHD OMR EGP JOD THB IDR PHP VND CHF HKD NZD CNY JPY KRW SEK NOK DKK PLN CZK HUF ZAR KES GHS TRY BRL MXN PKR BDT LKR'.split(' ').map(c => [new RegExp('\\b' + c + '\\b'), c]), [/¥/, 'JPY'], [/\bRM(?=\s?\d|\b)|\bMYR\b/, 'MYR'], [/\bSAR\b|﷼/, 'SAR'], [/\bAED\b/, 'AED'], [/₹|\bINR\b/, 'INR'], [/\bNGN\b|₦/, 'NGN'], [/\$/, '$']];

// These countries write the day first. Dollar invoices come from everywhere, so those get a second look.
const DAY_FIRST = new Set(['GBP', 'EUR', 'MYR', 'SGD', 'AUD', 'NZD', 'SAR', 'AED', 'INR', 'NGN']);

export function parseAmount(text) {
  let t = String(text).replace(/[^\d.,()\-−\s']/g, ' ').trim();
  const m = t.match(/[(\-−]?\s*\d[\d.,'\s]*\)?/);
  if (!m) return null;
  t = m[0]; const neg = /^[(\-−]/.test(t) || /^[^\d]*[-−]/.test(String(text));
  t = t.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  const dot = t.lastIndexOf('.'), com = t.lastIndexOf(',');
  let dec = null;
  if (dot >= 0 && com >= 0) dec = dot > com ? '.' : ',';
  else if (dot >= 0 || com >= 0) {
    const sep = dot >= 0 ? '.' : ',', parts = t.split(sep), tail = parts.at(-1);
    if (parts.length === 2 && (tail.length !== 3 || parts[0] === '0' || parts[0].length > 3)) dec = sep;
  }
  if (dec) { const i = t.lastIndexOf(dec); t = t.slice(0, i).replace(/[.,]/g, '') + '.' + t.slice(i + 1); }
  else t = t.replace(/[.,]/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

const DATE = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?[\s-]+[A-Za-z]{3,9}\.?,?[\s-]+\d{2,4}|[A-Za-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}/;
// order is 'dmy' or 'mdy' and only matters for dates such as 04/05/2026
export function parseDate(text, order = 'dmy') {
  const s = String(text).match(DATE)?.[0]; if (!s) return null;
  const words = s.match(/[A-Za-z]{3,}/)?.[0]; const n = s.match(/\d+/g).map(Number);
  let y, m, d, unsure = false;
  if (words && MONTHS.includes(words.slice(0, 3).toLowerCase())) { m = MONTHS.indexOf(words.slice(0, 3).toLowerCase()) + 1; [d, y] = n; }
  else if (words) return null;
  else if (n[0] > 999) [y, m, d] = n;
  else { let [a, b, c] = n; y = c; if (/\./.test(s)) [d, m] = [a, b]; else if (a > 12) [d, m] = [a, b]; else if (b > 12) [m, d] = [a, b]; else { unsure = a !== b; [d, m] = order === 'mdy' ? [b, a] : [a, b]; } }
  if (y < 100) y += 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d || y < 1990 || y > 2100) return null;
  return { iso: t.toISOString().slice(0, 10), unsure, raw: s };
}

// Groups words into lines, then into segments split at wide gaps.
export function toLines(words) {
  const lines = [];
  // "Invoice No: 12 | Date: 5 May" is several facts in one run of text, so cut it at the dividers.
  words = words.flatMap(w => { const parts = w.s.split(/(\s[|·•]\s)/); if (parts.length < 2) return w; let at = 0; const cw = w.w / w.s.length; return parts.map((p, i) => { const o = { ...w, s: p, x: w.x + at * cw, w: p.length * cw, cut: true }; at += p.length; return i % 2 ? null : o; }).filter(Boolean); });
  const list = words.filter(w => w.s.trim()).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  for (const w of list) {
    const mid = w.y + w.h / 2;
    const l = lines.findLast(l => l.page === w.page && Math.abs(l.mid - mid) < Math.min(l.h, w.h) * .55);
    if (l) { l.words.push(w); l.h = Math.max(l.h, w.h); } else lines.push({ page: w.page, mid, h: w.h, words: [w] });
  }
  for (const l of lines) {
    l.words.sort((a, b) => a.x - b.x); l.segs = [];
    for (const w of l.words) {
      const p = l.segs.at(-1), gap = p ? w.x - (p.x + p.w) : 0;
      if (p && !w.cut && !p.cut && gap < Math.max(p.h, w.h) * 1.15) { p.s += (gap > Math.min(p.h, w.h) * .12 && !/\s$/.test(p.s) ? ' ' : '') + w.s; p.w = Math.max(p.w, w.x + w.w - p.x); p.h = Math.max(p.h, w.h); p.y = Math.min(p.y, w.y); }
      else l.segs.push({ s: w.s, x: w.x, y: w.y, w: w.w, h: w.h, page: w.page, cut: w.cut });
    }
    l.segs.forEach(s => s.s = s.s.replace(/\s+/g, ' ').trim());
    l.text = l.segs.map(s => s.s).join('  ');
  }
  return lines;
}

const L = {
  number: [/^((tax|paid|cancell?ed|proforma|pro\s*forma|commercial)\s+)?invoice\s*(number|num\b|no\b|nr\b|id\b|reference|ref\b|#)\s*\.?\s*#?/i, /^inv\.?\s*(number|num|no|#)\.?/i, /^(document|doc|bill|statement)\s*(number|no|#)\.?/i, /^invoice\s*:/i, /^#(?=\s|:|$)/, /^(our\s+)?ref(erence)?\b\.?/i, /^no\.?\s*:/i, /^(tax\s+)?invoice\b(?=\s+[A-Z]{0,4}[-/]?\d)/i],
  date: [/^(tax\s+)?invoice\s*date/i, /^(date\s*(of\s*issue|issued)|issued?\s*(date|on)?)\b/i, /^(document|bill)\s*date/i, /^tax\s*point/i, /^dated?\b/i],
  due: [/^date\s*due\b/i, /^(payment\s*)?due\s*(date|by|on)?\b(?!\s*(amount|total|balance))/i, /^pay(able|ment)?\s*(due\s*)?(by|before)\b/i, /\b((paid|payable)\s+by|(payment is )?due\s+(by|on|before))\b/i],
  po: [/^(your\s+)?(p\.?\s?o\b\.?(?!\s*-?\s*\d|\s*box)|purchase\s*order)\s*(number|num|no|ref|#)?\b\.?/i, /^(your\s+)?order\s*(no|number|ref|reference|#)\.?/i],
  taxId: [/(vat|gst|sst|tax)\s*(reg(istration)?\.?)?\s*(id|no|number|nr)\b\.?/i, /\bUSt-?IdNr\.?/i, /\b(ABN|TRN|EIN|TIN)\b/],
  subtotal: [/^sub\s*-?\s*total(?=\s*(\(|:|[-\d$£€]|(RM|[A-Z]{3})\b|$))/i, /^(net\s*(total|amount)|total\s*(net|excl\w*\.?|before|ex)(\s*(vat|gst|sst|tax))?)(?=\W|$)/i, /^net\s*:?$/i, /^amount\s*before\s*tax/i],
  tax: [/^((sales|service)\s*)?tax\b(?!\s*(id|inv|no|reg|point))/i, /^(vat|gst|sst|hst|pst|mwst)\b(?!\s*(no|reg|id|num))/i],
  discount: [/^(less\s*)?(trade\s*)?discount\b/i],
  shipping: [/^(shipping|freight|delivery|carriage|postage)\b/i],
  total: [/^(grand|invoice|final|overall)\s*total\b/i, /^total\s*(due|payable|amount\s*due|incl\w*\.?(\s*(vat|gst|sst|tax))?|amount|to\s*pay)(?=\W|$)/i, /^total\b(?!\s*(excl|net|before|ex\b|tax|vat|gst|items|qty|quantity|liab))/i, /^(amount|balance)\s*(due|payable|owing)\b/i],
};
const ANY = Object.values(L).flat();
const isLabel = s => ANY.some(r => r.test(s));
const clean = s => s.replace(/^(?:[\s:.#–]|-(?=\s))+/, '').trim();
const MONEY = /^[-−(]?\s*(?:[A-Z]{0,3}[$£€₹₦]|[A-Z]{2,3}|﷼)?\s*[-−]?\s*\d[\d.,'\s]*\)?\s*(?:[A-Z]{3}|[$£€])?$/;
const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);

// Finds a label, then looks for its value in the same text, to the right, then underneath.
function find(lines, labels, accept, opt = {}) {
  const hits = [];
  labels.forEach((re, rank) => lines.forEach((l, li) => l.segs.forEach((seg, si) => {
    const m = seg.s.match(re); if (!m) return;
    const rest = clean(seg.s.slice(m.index + m[0].length)); let v;
    if (rest && (v = accept(rest)) != null) return hits.push({ rank, li, page: l.page, y: seg.y, value: v, raw: rest, box: seg, how: 0 });
    if (rest && !opt.loose && rest.length > 22) return;
    for (const n of l.segs.slice(si + 1)) { if (isLabel(n.s)) break; if ((v = accept(clean(n.s))) != null) return hits.push({ rank, li, page: l.page, y: seg.y, value: v, raw: n.s, box: n, how: 1 }); if (!opt.loose) break; }
    if (opt.below === false) return;
    for (const b of lines.slice(li + 1, li + 4)) {
      if (b.page !== l.page || b.mid - l.mid > seg.h * 3.2) break;
      const n = b.segs.filter(n => overlap(n, seg) > 0 || Math.abs(n.x - seg.x) < 6).find(n => !isLabel(n.s) && accept(clean(n.s)) != null);
      if (n) return hits.push({ rank, li, page: l.page, y: seg.y, value: accept(clean(n.s)), raw: n.s, box: n, how: 2 });
    }
  })));
  return hits;
}
const first = hits => hits.sort((a, b) => a.rank - b.rank || a.how - b.how || a.li - b.li)[0];
const field = h => h ? { value: h.value, raw: h.raw, box: { page: h.box.page, x: h.box.x, y: h.box.y, w: h.box.w, h: h.box.h } } : { value: null };
const SUFFIX = /\b(ltd|limited|llc|inc|plc|gmbh|bhd|pte|pty|co|corp|ag|bv|s\.?a|llp|srl|est|services|studio|group|trading)\b\.?/i;

function readItems(lines) {
  const H = { desc: /^(description|item|items|product|details|service|services|particulars)\b/i, qty: /^(qty|quantity|units?|hours|hrs|days)$/i, price: /^(unit\s*(price|cost)|price|rate|unit|cost)\b/i, amount: /^(amount|line\s*total|total|net)\b/i };
  const items = []; let cols = null, pageOf = 0, start = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], found = {};
    if (l.segs.length >= 3) for (const s of l.segs) for (const k in H) if (!found[k] && H[k].test(s.s) && !(k === 'price' && found.price)) { found[k] = s; break; }
    if (found.desc && (found.amount || found.price) && Object.keys(found).length >= 3) { cols = found; pageOf = l.page; if (start < 0) start = i; continue; }
    if (!cols || l.page !== pageOf) { if (cols && l.page !== pageOf && L.subtotal.concat(L.total).some(r => l.segs.some(s => r.test(s.s)))) break; continue; }
    if (l.segs.some(s => [...L.subtotal, ...L.total, ...L.tax, ...L.discount].some(r => r.test(s.s))) && l.segs.length <= 3) break;
    const row = { desc: [], qty: null, price: null, amount: null }; let box = null;
    for (const s of l.segs) {
      let best = null, d = Infinity;
      for (const k in cols) { const c = cols[k], q = k === 'desc' ? Math.abs(s.x - c.x) : Math.min(Math.abs(s.x + s.w - c.x - c.w), Math.abs(s.x + s.w / 2 - c.x - c.w / 2), Math.abs(s.x - c.x)); if (q < d) { d = q; best = k; } }
      if (best !== 'desc' && MONEY.test(s.s)) { row[best] = parseAmount(s.s); } else row.desc.push(s.s);
      const r = { x: s.x, y: s.y, x2: s.x + s.w, y2: s.y + s.h }; box = box ? { x: Math.min(box.x, r.x), y: Math.min(box.y, r.y), x2: Math.max(box.x2, r.x2), y2: Math.max(box.y2, r.y2) } : r;
    }
    const desc = row.desc.join(' ');
    if (row.amount != null || (row.qty != null && row.price != null)) {
      if (row.amount == null) row.amount = Math.round(row.qty * row.price * 100) / 100;
      items.push({ description: desc, qty: row.qty, price: row.price, amount: row.amount, last: l.mid, box: { page: l.page, x: box.x, y: box.y, w: box.x2 - box.x, h: box.y2 - box.y } });
    } else if (desc && items.length && items.at(-1).box.page === l.page && l.mid - items.at(-1).last < l.h * 2) { items.at(-1).description += ', ' + desc; items.at(-1).last = l.mid; }
  }
  items.forEach(i => delete i.last);
  return { items, start };
}

export function extract(words) {
  const lines = toLines(words), all = lines.map(l => l.text).join('\n');
  const { items, start } = readItems(lines);
  const f = {};
  const hasDigit = s => { const t = s.split(/\s{2,}|\s(?=[A-Za-z]{3,}\b)/)[0].trim(); return /\d/.test(t) && t.length >= 2 && t.length <= 30 && !DATE.test(t) && /^[#A-Z0-9][\w\-/.# ]*$/i.test(t) && !/^\d+[.,]\d{2}$/.test(t) ? t.replace(/^#\s*/, '') : null; };
  const isDate = s => DATE.test(s) && parseDate(s) ? s.match(DATE)[0] : null;
  const isMoney = s => { const t = s.replace(/^((sales|service)\s+tax|vat|gst|sst)\b\s*/i, '').replace(/^\(?@?\s*\d+([.,]\d+)?\s*%\)?\s*:?\s*/, '').replace(/^\(\s*[A-Z]{2,3}\s*\)\s*:?\s*/, '').replace(/^(?:[A-Z]{3})\s*:?\s*(?=[A-Z$£€\d])/, m => m); return MONEY.test(t.trim()) && /\d/.test(t) ? parseAmount(t) : null; };
  const head = start > 0 ? lines.slice(0, start) : lines;

  f.invoiceNumber = field(first(find(head, L.number, hasDigit)) || first(find(lines, L.number, hasDigit)));
  f.poNumber = field(first(find(head, L.po, hasDigit)));
  f.taxId = field(first(find(lines, L.taxId, s => { const t = s.match(/^[A-Z]{0,3}[\d][\dA-Z\- ]{5,20}|^[A-Z]{1,3}\s?\d[\d\- ]{5,20}/)?.[0].trim(); return t && !DATE.test(t) ? t : null; })));
  const due = first(find(lines, L.due, isDate)), issued = first(find(lines, L.date, isDate).filter(h => h.box !== due?.box));

  // Money: labels sit beside their amount, and totals come after the items.
  const after = start >= 0 ? lines.slice(start + 1) : lines, mo = { loose: true, below: false };
  let sub = find(after, L.subtotal, isMoney, mo).at(-1);
  const taxes = find(after, L.tax, isMoney, mo).filter((h, i, a) => a.findIndex(o => o.box === h.box) === i && (!sub || h.li >= sub.li || h.page > sub.page));
  let disc = find(after, L.discount, isMoney, mo).at(-1), ship = find(after, L.shipping, isMoney, mo).filter(h => sub && h.li > sub.li).at(-1);
  const tots = find(after, L.total, isMoney, mo).filter(h => !sub || h.li > sub.li);
  const tax = taxes.length ? { ...taxes[0], value: Math.round(taxes.reduce((a, h) => a + h.value, 0) * 100) / 100 } : null;
  const want = sub ? sub.value - Math.abs(disc?.value || 0) + (ship?.value || 0) + (tax?.value || 0) : null;
  const total = tots.find(h => want != null && Math.abs(h.value - want) < .011) || first(tots);
  f.subtotal = field(sub); f.discount = field(disc && { ...disc, value: Math.abs(disc.value) }); f.shipping = field(ship); f.tax = field(tax); f.total = field(total);

  // Currency: prefer what is printed next to the total.
  let currency = null, currencyAssumed = false;
  for (const src of [total?.raw, sub?.raw, all]) { const hit = src && SYMBOLS.find(([r]) => r.test(src)); if (hit) { currency = hit[1]; break; } }
  if (currency === '$') { const code = all.match(/\b(USD|AUD|SGD|CAD|NZD|HKD)\b/)?.[0]; currency = code || (/\bABN\b/.test(all) ? 'AUD' : 'USD'); currencyAssumed = !code && !/\bABN\b/.test(all); }
  f.currency = { value: currency };

  // 04/05/2026 is April or May. Look for proof elsewhere on the page before falling back to the currency.
  const slashes = [...all.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}\b/g)].map(m => [+m[1], +m[2]]);
  const proof = slashes.some(([a]) => a > 12) ? 'dmy' : slashes.some(([, b]) => b > 12) ? 'mdy' : null;
  const order = proof || (currency === 'USD' ? 'mdy' : 'dmy'); let dateAmbiguous = false;
  for (const [k, h] of [['invoiceDate', issued], ['dueDate', due]]) { f[k] = field(h); if (h) { const p = parseDate(h.value, order); f[k].value = p.iso; if (p.unsure && !proof && !DAY_FIRST.has(currency)) dateAmbiguous = true; } }

  // Supplier: the biggest line near the top that is not the word "invoice", a label or the customer.
  const top = head.filter(l => l.page === 1), maxY = Math.max(...words.filter(w => w.page === 1).map(w => w.y), 500);
  const customer = top.flatMap(l => l.segs).find(s => /^(bill(ed)?|invoiced?|sold|ship)\s*to\b|^customer\b/i.test(s.s));
  const cand = top.flatMap(l => l.segs).filter(s => s.y < maxY * .5 && /[A-Za-z]{3}/.test(s.s) && !/^(tax\s+|commercial\s+)?invoice$|^(statement|receipt|page|original|copy)\b/i.test(s.s) && !isLabel(s.s) && !/@|www\.|\d{4,}|^\d/.test(s.s)
    && !/^(bill(ed)?|invoiced?|sold|ship)\s*to\b|^customer\b/i.test(s.s) && !/^(e-?receipt|supplier|vendor|not paid|(cancell?ed|paid|credit)\b)/i.test(s.s) && s.s.length < 70 && !MONEY.test(s.s) && !(customer && s.y > customer.y && Math.abs(s.x - customer.x) < 40))
    .map(s => ({ s, score: s.h + (SUFFIX.test(s.s) ? 5 : 0) - s.y / maxY * 8 })).sort((a, b) => b.score - a.score)[0]?.s;
  const from = first(find(head, [/^(from|supplier|seller|vendor)\b/i], s => /[A-Za-z]{3}/.test(s) && s.length < 70 && !/^(customer|client|buyer|bill(ed)?\s*to|to)\b/i.test(s) ? s : null, { loose: true }));
  f.vendor = from ? field(from) : field(cand && { value: cand.s, raw: cand.s, box: cand });
  const heads = head.filter(l => l.page === 1).flatMap(l => l.segs).map(s => s.s);
  const kind = heads.some(s => /^credit\s*(note|memo)/i.test(s)) ? 'credit' : heads.some(s => /^cancell?ed\b|invoice has been cancell?ed/i.test(s)) ? 'cancelled' : heads.some(s => /^(e-?\s*|payment\s+|official\s+)?receipt$/i.test(s)) ? 'receipt' : heads.some(s => /^(quotation|quote|estimate|pro\s*-?forma)\b/i.test(s)) ? 'quote' : 'invoice';
  return { fields: f, items, kind, currencyAssumed, dateAmbiguous, lines: lines.length };
}
