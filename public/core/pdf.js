// Turns a PDF.js document into the positioned words that extract.js reads.
export async function pdfWords(pdf, maxPages = 20) {
  const words = [], pages = [];
  for (let p = 1; p <= Math.min(pdf.numPages, maxPages); p++) {
    const page = await pdf.getPage(p), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
    pages.push({ w: vp.width, h: vp.height });
    for (const t of tc.items) {
      // Stripe and others draw hyphens with a font that has no text for them, so they arrive as empty characters.
      const str = t.str?.replace(/[\u0000-\u0008\u000e-\u001f\ufffd]/g, '-').replace(/[\u2010\u2011]/g, '-'); if (!str?.trim()) continue;
      const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]), h = Math.hypot(t.transform[2], t.transform[3]) || t.height || 10;
      words.push({ s: str, x, y: y - h * .8, w: t.width, h, page: p });
    }
  }
  return { words, pages };
}
