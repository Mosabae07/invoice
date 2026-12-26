// The checks a careful bookkeeper would make before an invoice goes in the sheet.
const near = (a, b, tol = .011) => Math.abs(a - b) <= tol;
const money = n => Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const norm = s => String(s || '').toLowerCase().replace(/\b(ltd|limited|llc|inc|plc|gmbh|sdn|bhd|pte|pty|co)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
export const REQUIRED = { vendor: 'supplier', invoiceNumber: 'invoice number', invoiceDate: 'invoice date', currency: 'currency', total: 'total' };
export const key = v => norm(v.vendor) + '|' + norm(v.invoiceNumber);

// v: plain values. items: line items. others: invoices already accepted, as { id, values }.
// Each result is { level: 'stop' | 'warn' | 'ok', field, text }. Anything but 'ok' sends the invoice to review.
export function check(v, items = [], others = [], meta = {}, today = new Date()) {
  const out = [], add = (level, field, text) => out.push({ level, field, text });
  const KIND = { credit: 'This is a credit note, not a bill to pay.', cancelled: 'This invoice says it was cancelled.', receipt: 'This is a receipt, so it may already be paid.', quote: 'This is a quote, not an invoice.' };
  if (KIND[meta.kind]) add('stop', 'invoiceNumber', KIND[meta.kind]);
  for (const k in REQUIRED) if (v[k] == null || v[k] === '') add('stop', k, `No ${REQUIRED[k]} found.`);
  const sum = items.reduce((a, i) => a + (i.amount || 0), 0);
  if (v.subtotal != null && v.total != null) {
    const want = v.subtotal - (v.discount || 0) + (v.shipping || 0) + (v.tax || 0), gap = v.total - want;
    if (near(gap, 0)) add('ok', 'total', 'Subtotal, tax and total add up.');
    else add('stop', 'total', `The total is ${money(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than the amounts above it, which come to ${money(want)}.`);
  } else if (v.total != null) {
    const want = sum - (v.discount || 0) + (v.shipping || 0) + (v.tax || 0);
    if (items.length && near(want, v.total, .05)) add('ok', 'total', 'Line items and total add up.'); else add('warn', 'subtotal', 'No subtotal found, so the total could not be checked.');
  }
  if (items.length) {
    const bad = items.filter(i => i.qty != null && i.price != null && !near(i.qty * i.price, i.amount, Math.max(.02, Math.abs(i.qty) * .006)));
    if (bad.length) add('warn', 'items', `${bad.length} line ${bad.length > 1 ? 'items do' : 'item does'} not multiply out: ${bad[0].description}.`);
    if (v.subtotal != null) near(sum, v.subtotal, .05) ? add('ok', 'subtotal', `${items.length} line ${items.length > 1 ? 'items match' : 'item matches'} the subtotal.`) : add('warn', 'subtotal', `Line items come to ${money(sum)}, but the subtotal says ${money(v.subtotal)}.`);
  }
  const same = others.find(o => key(o.values) === key(v) && v.invoiceNumber);
  const like = !same && v.total && others.find(o => norm(o.values.vendor) === norm(v.vendor) && o.values.total === v.total && o.values.invoiceDate === v.invoiceDate);
  if (same) add('stop', 'invoiceNumber', `Duplicate. ${v.invoiceNumber} from this supplier is already here${same.name ? ' (' + same.name + ')' : ''}.`);
  else if (like) add('warn', 'invoiceNumber', `Same supplier, date and total as ${like.values.invoiceNumber}. It may be a duplicate.`);
  else if (v.invoiceNumber && v.vendor) add('ok', 'invoiceNumber', 'Not a duplicate.');
  const iso = new Date(today.getTime() - today.getTimezoneOffset() * 6e4 + 864e5).toISOString().slice(0, 10);
  if (v.invoiceDate && v.invoiceDate > iso) add('warn', 'invoiceDate', 'The invoice date is in the future.');
  if (v.invoiceDate && v.dueDate && v.dueDate < v.invoiceDate) add('warn', 'dueDate', 'The due date is before the invoice date.');
  if (meta.dateAmbiguous) add('warn', 'invoiceDate', 'The day and month could be the other way round.');
  if (meta.currencyAssumed) add('note', 'currency', '$ was read as US dollars.');
  if (meta.source === 'scan') add('warn', 'vendor', 'Read from a scan. Compare the values with the page.');
  return out;
}
export const needsReview = checks => checks.some(c => c.level === 'stop' || c.level === 'warn');
