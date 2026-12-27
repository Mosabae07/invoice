// node test/score.mjs unseen [-v] : how often the bot is right, unsure or wrong.
import fs from 'node:fs'; import { SHOP } from '../public/shop.js'; import { units, match } from '../public/bot.js'; import { embed, check } from '../core/models.js';
const set = process.argv[2] || 'unseen', Q = JSON.parse(fs.readFileSync(new URL(`./questions-${set}.json`, import.meta.url))), show = process.argv.includes('-v');
export const brain = { embed: async q => (await embed([q]))[0], check }; const kb = { ...SHOP, vecs: {} }; for (const a of kb.articles) kb.vecs[a.id] = await embed(units(a));
const c = { right: 0, wrong: 0, offered: 0, passed: 0, quiet: 0, bad: 0 };
for (const [id, qs] of Object.entries(Q)) for (const q of qs) { const { ok, r, best } = await match(q, kb, brain);
  const v = id === 'none' ? (ok ? 'bad' : 'quiet') : ok ? (best.a.id === id ? 'right' : 'wrong') : r.slice(0, 3).some(x => x.a.id === id) ? 'offered' : 'passed'; c[v]++;
  if (show || v !== 'right' && v !== 'quiet') console.log([v, id, best.a.id, best.total.toFixed(2), q].join('\t')); }
const n = c.right + c.wrong + c.offered + c.passed; console.log(`\n${set}: ${n} questions the FAQ covers: ${c.right} answered, ${c.offered} offered as a choice, ${c.passed} passed on, ${c.wrong} wrong. ${c.bad + c.quiet} it doesn't cover: ${c.quiet} admitted, ${c.bad} wrongly answered.`);
