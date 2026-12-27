// Two small open models that run on the server, with no AI account or cost per message.
// all-MiniLM-L6-v2 turns sentences into vectors. ms-marco-MiniLM-L-6-v2 scores how well a line fits a question. Both are Apache-2.0.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import * as ort from 'onnxruntime-web/wasm';
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VOCAB = path.join(here, 'model', 'vocab.txt');
ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
ort.env.wasm.wasmPaths = Object.fromEntries(['mjs', 'wasm'].map(x => [x, pathToFileURL(path.join(here, 'model', 'runtime', `ort-wasm-simd-threaded.${x}`)).href]));
const file = n => new Uint8Array(fs.readFileSync(path.join(here, 'model', n))), opened = {};
let vocab; const words = () => vocab ??= new Map(fs.readFileSync(VOCAB, 'utf8').split('\n').map((w, i) => [w.replace(/\r$/, ''), i]));
const open = n => opened[n] ??= ort.InferenceSession.create(file(n), { graphOptimizationLevel: 'all' });
// BERT's own word splitting: lower case, no accents, punctuation apart, then the longest known pieces.
export function pieces(text) { words();
  const parts = text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '').replace(/([\p{P}\p{S}]|[\u4e00-\u9fff])/gu, ' $1 ').split(/\s+/).filter(Boolean), out = [];
  for (const w of parts) { let i = 0; const got = []; if (w.length > 100) { out.push(100); continue; }
    while (i < w.length) { let j = w.length, id; while (j > i && (id = vocab.get((i ? '##' : '') + w.slice(i, j))) === undefined) j--; if (j === i) { got.length = 0; got.push(100); break; } got.push(id); i = j; }
    out.push(...got); }
  return out;
}
export async function embed(texts) {
  const s = await open('minilm.onnx'), out = [];
  for (let b = 0; b < texts.length; b += 16) {
    const ids = texts.slice(b, b + 16).map(t => [101, ...pieces(t).slice(0, 126), 102]), n = ids.length, len = Math.max(...ids.map(x => x.length));
    const a = new BigInt64Array(n * len), m = new BigInt64Array(n * len); ids.forEach((r, i) => r.forEach((v, j) => { a[i * len + j] = BigInt(v); m[i * len + j] = 1n; }));
    const T = d => new ort.Tensor('int64', d, [n, len]), r = await s.run({ input_ids: T(a), attention_mask: T(m), token_type_ids: T(new BigInt64Array(n * len)) }), h = r[s.outputNames[0]].data, D = 384;
    ids.forEach((row, i) => { const v = new Float32Array(D); row.forEach((_, j) => { for (let k = 0; k < D; k++) v[k] += h[(i * len + j) * D + k]; }); const z = Math.hypot(...v); out.push(Array.from(v, x => Math.round(x / z * 1e4) / 1e4)); });
  }
  return out;
}
// For each list of lines, the best score any line gets for this question.
export async function check(q, lists) {
  const s = await open('check.onnx'), flat = lists.flat(), score = [];
  for (let b = 0; b < flat.length; b += 16) {
    const rows = flat.slice(b, b + 16).map(d => { const x = pieces(q).slice(0, 60), y = pieces(d).slice(0, 100); return { ids: [101, ...x, 102, ...y, 102], mark: x.length + 2 }; }), n = rows.length, len = Math.max(...rows.map(r => r.ids.length));
    const a = new BigInt64Array(n * len), m = new BigInt64Array(n * len), t = new BigInt64Array(n * len); rows.forEach((r, i) => r.ids.forEach((v, j) => { a[i * len + j] = BigInt(v); m[i * len + j] = 1n; if (j >= r.mark) t[i * len + j] = 1n; }));
    const T = d => new ort.Tensor('int64', d, [n, len]), o = await s.run({ input_ids: T(a), attention_mask: T(m), token_type_ids: T(t) }); score.push(...o[s.outputNames[0]].data);
  }
  let k = 0; return lists.map(l => Math.round(Math.max(...score.slice(k, k += l.length)) * 100) / 100);
}
