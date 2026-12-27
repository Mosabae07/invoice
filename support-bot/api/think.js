// POST { texts: [...] } gives their vectors. POST { q, lists: [[...], ...] } scores how well each list answers q. Nothing is stored.
import { embed, check } from '../core/models.js'; import { pack } from '../public/bot.js';
const line = t => typeof t === 'string' && t.length > 0 && t.length <= 700;
export default async (req, res) => {
  const bad = (c, m) => res.status(c).json({ error: m });
  try {
    if (req.method !== 'POST') return bad(405, 'Send a POST request.');
    const { texts, q, lists } = req.body || {};
    if (Array.isArray(texts)) { if (!texts.length || texts.length > 64 || !texts.every(line)) return bad(400, 'Send 1 to 64 short texts.'); return res.status(200).json({ vecs: (await embed(texts)).map(pack) }); }
    if (line(q) && Array.isArray(lists) && lists.length && lists.length <= 4 && lists.every(l => Array.isArray(l) && l.length && l.length <= 24 && l.every(line))) return res.status(200).json({ scores: await check(q, lists) });
    return bad(400, 'Send texts, or q with lists.');
  } catch (e) { console.error(e); return bad(500, 'Something went wrong on the server.'); }
};
