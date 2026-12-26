import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pdfWords } from '../public/core/pdf.js';
import { extract } from '../public/core/extract.js';
export async function readPdf(path) {
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(path)), verbosity: 0 }).promise;
  const { words } = await pdfWords(pdf); const r = extract(words); await pdf.loadingTask?.destroy?.(); return { ...r, words };
}
export const values = r => Object.fromEntries(Object.entries(r.fields).map(([k, f]) => [k, f.value]));
