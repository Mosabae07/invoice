// Reads every invoice in the test set and compares each field with the answer it was drawn from.
import fs from 'node:fs';
import { readPdf, values } from './read.js';
const MAP = { vendor: 'vendor', no: 'invoiceNumber', date: 'invoiceDate', due: 'dueDate', po: 'poNumber', cur: 'currency', sub: 'subtotal', tax: 'tax', total: 'total' };
const set = process.argv[2] || 'set', dir = new URL('./' + set + '/', import.meta.url).pathname, T = JSON.parse(fs.readFileSync(new URL('./' + set + '.json', import.meta.url)));
const score = {}, wrong = []; let perfect = 0, n = 0;
for (const f0 in T) { const f = f0.endsWith('.pdf') ? f0 : f0 + '.pdf'; T[f] = T[f0];
  const r = await readPdf(dir + f), v = values(r); let ok = true; n++;
  const cmp = (k, got, want) => { score[k] ??= [0, 0]; score[k][1]++; const same = got === want || (got ?? null) === (want ?? null) || (typeof want === 'number' && Math.abs(got - want) < .005); if (same) score[k][0]++; else { ok = false; wrong.push(`${f} ${k}: read ${JSON.stringify(got)}, should be ${JSON.stringify(want)}`); } };
  for (const k in MAP) cmp(k, v[MAP[k]], k === 'no' ? T[f].no.replace(/^#/, '') : T[f][k]);
  cmp('line items', r.items.length, T[f].items); if (ok) perfect++;
}
for (const k in score) console.log(k.padEnd(12), score[k].join('/'));
console.log(`every field right: ${perfect}/${n}`); if (wrong.length) console.log('\n' + wrong.slice(0, 40).join('\n'));
