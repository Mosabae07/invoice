// Reads scans and photos in the browser with Tesseract. The page image never leaves the device.
let worker, loading;
const url = p => new URL('../vendor/' + p, import.meta.url).href;
async function start(onStep) {
  loading ??= (async () => {
    if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = url('tesseract.min.js'); s.onload = ok; s.onerror = () => no(new Error('The scan reader did not load.')); document.head.append(s); });
    worker = await new Promise((ok, no) => window.Tesseract.createWorker('eng', 1, { workerPath: url('worker.min.js'), corePath: url('').replace(/\/$/, ''), langPath: url('').replace(/\/$/, ''), logger: m => onStep?.(m), errorHandler: no }).then(ok, no));
    await worker.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
  })();
  try { await loading; } catch { loading = null; throw new Error('Scans cannot be read on this page because the reader did not load. PDFs with real text still work.'); }
}
export async function scanWords(canvas, scale, page, onStep) {
  await start(onStep);
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const ls = data.blocks.flatMap(b => b.paragraphs.flatMap(p => p.lines));
  // Straighten a page that went through the scanner crooked: use the typical slope of its lines.
  const slopes = ls.filter(l => l.bbox.x1 - l.bbox.x0 > 120).map(l => (l.baseline.y1 - l.baseline.y0) / (l.baseline.x1 - l.baseline.x0)).filter(Number.isFinite).sort((a, b) => a - b);
  const tilt = slopes[slopes.length >> 1] || 0;
  const words = ls.flatMap(l => { const hs = l.words.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b), h = hs[hs.length >> 1]; return l.words.filter(w => w.confidence > 25 && /[A-Za-z0-9$£€]/.test(w.text)).map(w => { const b = w.bbox, mid = (b.y0 + b.y1) / 2 - tilt * b.x0; return { s: w.text, x: b.x0 / scale, y: (mid - h / 2) / scale, w: (b.x1 - b.x0) / scale, h: h / scale, page }; }); });
  return { words, tilt };
}
