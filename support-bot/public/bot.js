// The bot's rules. It only repeats answers the business wrote, and it passes the customer on when it isn't sure.
// Tuned on 104 test questions: a sure answer must clear the bar and beat the next article by a clear gap.
const BAR = 0.42, CLEAR = 0.85, GAP = 0.12, MAYBE = 0.30, SELL = /\bdo (you|u) (sell|have|stock|offer|make|do)\b/i;
const STOP = new Set('a an and any are as at be been but by can could did do does for from get got had has have how i if im in is it its ive just me my of on or our out so than that the their them then there they this to up us was we were what when where which who why will with would you your please hi hello hey thanks dont not'.split(' '));
const stem = w => w.length > 4 ? w.replace(/(ings?|ies|ied|ers?|ed|es|s|ly)$/, '') : w.replace(/s$/, '');
export const words = t => (t.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || []).filter(w => !STOP.has(w)).map(stem);
// Vectors travel as short text: 384 small whole numbers in base64.
export const pack = v => btoa(String.fromCharCode(...Array.from(v, x => Math.max(-127, Math.min(127, Math.round(x * 400))) & 255)));
export const unpack = t => { const b = atob(t), v = new Float32Array(b.length); for (let i = 0; i < b.length; i++) v[i] = ((b.charCodeAt(i) << 24) >> 24) / 400; return v; };
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// Every article is searched by its title, each of its sentences and the other ways people ask it.
export const units = a => [a.title, ...(a.also || []), ...(a.body.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || []).map(s => s.trim()).filter(s => s.length > 12).slice(0, 12)];
export function rank(question, qv, articles, vecs) {
  const q = [...new Set(words(question))], bags = articles.map(a => new Set(words([a.title, a.body, ...(a.also || [])].join(' '))));
  const idf = w => Math.log(1 + articles.length / (bags.filter(b => b.has(w)).length + .5)), all = q.reduce((s, w) => s + idf(w), 0) || 1;
  return articles.map((a, i) => { const key = q.reduce((s, w) => s + (bags[i].has(w) ? idf(w) : 0), 0) / all, v = vecs?.[a.id], sem = qv && v ? Math.max(...v.map(x => dot(qv, x))) : null;
    return { a, key, sem, score: sem == null ? key * .8 : sem + key * .12 }; }).sort((x, y) => y.score - x.score);
}

// Two models vote: one finds articles with a similar meaning, the other checks whether each one fits the question.
export async function match(q, kb, brain) {
  const vec = await brain.embed(q), r = rank(q, vec, kb.articles, kb.vecs).slice(0, 4);
  if (!r.length) return { ok: false, r };
  const lines = vec ? await brain.check(q, r.map(x => units(x.a))) : null;
  r.forEach((x, i) => { x.total = x.score + (lines ? .015 * Math.max(-8, Math.min(4, lines[i])) : 0); }); r.sort((x, y) => y.total - x.total);
  const [a, b] = r, lead = b ? a.total - b.total : 1;
  // "Do you sell X?" looks alike whatever X is, so it needs a near exact match.
  const ok = vec ? a.total >= BAR && (a.total >= CLEAR || lead >= GAP) && !(a.score < .9 && SELL.test(q)) : a.key >= .6 && lead >= .15;
  return { ok, r: r.filter(x => x.total >= (vec ? MAYBE : .2)) , best: a };
}

const PERSON = /\b(real|actual|live|human)\s*(person|human|agent|being)?\b.*\b(talk|speak|chat|help)|\b(talk|speak|chat|connect|transfer|put me through|pass me)\b.{0,25}\b(person|human|someone|somebody|agent|staff|team|manager|representative|people)\b|^\W*(human|agent|person|representative|real person|operator)\W*(please)?\W*$|\b(call|phone|ring) me\b/i;
const URGENT = [[/\b(allerg\w*|ill|sick|poison\w*|vomit\w*|hospital|choke\w*|injur\w*|burn(ed|t) (me|my)|rash|pregnan\w*|breast ?feeding|medication)\b/i, 'health'], [/\b(lawyer|solicitor|sue|suing|legal action|court|trading standards)\b/i, 'legal'], [/\b(charge ?back|fraud\w*|scam\w*|stolen|hacked|charged (me )?twice|double[- ]charged|didn'?t (make|place) this order)\b/i, 'payment problem'], [/\b(glass|metal|plastic|insect|bug|mou?ld\w*)\b.{0,30}\b(in|inside|on)\b.{0,20}\b(bag|coffee|beans)\b/i, 'food safety']];
const THING = '(order|parcel|package|delivery|coffee|beans|bags?|it|stuff)', ORDER = new RegExp(`\\b(where('?s| is| are)|wheres|what('?s| has)? happened (to|with)|any news (on|about)|update on|status of|check( on)?)\\s+(my|the|our|it)\\b(?!.{0,20}\\brefund)|\\btrack(ing)?\\b|\\border status\\b|\\b(my|the|our)\\s+(\\w+\\s+)?${THING}\\b.{0,20}\\b(has ?n'?t|have ?n'?t|has not|not|never|did ?n'?t|still ha\\w+)\\b.{0,14}\\b(arrived?|come|came|here|turned up|delivered|shown up|show up)\\b|\\b(my|the)\\s+${THING}\\s+(is|are)\\s+(\\w+\\s+)?late\\b|\\b(still waiting (for|on)|have ?n'?t (got|received)|never (got|received)|did ?n'?t (get|receive))\\s+(my|the)\\s+${THING}\\b`, 'i');
const HELLO = /^\W*(hi|hello|hey|good (morning|afternoon|evening)|hiya|yo)( there| team)?\W*$/i, CHAT = new Set('ok okay great perfect cool thanks thank you so much a lot cheers ta brilliant got it that thats is all helpful helps no bye goodbye lovely nice for your help the very'.split(' ')), thanks = t => { const w = t.toLowerCase().replace(/['’]/g, '').match(/[a-z]+/g) || []; return w.length > 0 && w.length < 9 && w.every(x => CHAT.has(x)); };
export const EMAIL = /[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}/i, NUMBER = /(?:#|\b(?:TW-?)?)(\d{4,7})\b/i;
const NO = /^\W*(no|nope|never ?mind|cancel|forget it|skip|stop)\b/i;

export const fresh = () => ({ step: null, order: {}, misses: 0, topic: null, tries: 0, email: null });
const say = (text, more = {}) => ({ text, ...more });
// One message can hold two questions. Split it only when both halves can stand alone.
export function split(t) { const p = t.split(/\?+\s*|\s+(?:and|also|plus)\s+(?=(?:also\s+)?(?:how|what|when|where|which|who|can|could|do|does|is|are|will)\b)/i).map(s => s.trim().replace(/^(and|also)\s+/i, '')).filter(s => words(s).length); return p.length > 1 ? p.slice(0, 3) : [t]; }

export function handover(s, reason, lead) { s.step = 'email'; s.reason = reason;
  if (s.email) return done(s, s.email, lead);
  return { out: [say(`${lead} What email should they reply to?`)], events: [] }; }
function done(s, email, lead = 'Thanks.') { s.step = null; s.email = email; s.misses = 0; return { out: [say(`${lead} I've passed this chat to the team, and they'll reply to ${email}. You can keep asking me things while you wait.`, { ticket: true })], events: [{ type: 'ticket', reason: s.reason, email }] }; }

// kb = { name, articles, vecs, orders }. brain = { embed(q), check(q, lists) }; embed gives null when the models can't be reached.
export async function reply(s, text, kb, brain) {
  text = text.trim().slice(0, 600); const mail = text.match(EMAIL)?.[0]?.replace(/[.]+$/, '').toLowerCase(), num = text.replace(EMAIL, '').match(NUMBER)?.[1], hasOrders = kb.orders?.length > 0;
  const urgent = URGENT.find(([r]) => r.test(text));
  if (urgent) return handover(s, urgent[1], urgent[1] === 'health' ? "I'm sorry. A person should deal with this, not a bot. If anyone is unwell, please contact a doctor now." : "I'm sorry about this. A person should deal with it, not a bot.");
  if (PERSON.test(text)) return handover(s, 'asked for a person', 'Of course.');
  if (s.step === 'email') {
    if (mail) return done(s, mail);
    if (NO.test(text)) { s.step = null; return { out: [say("No problem, I won't pass it on. What else can I help with?")], events: [] }; }
    s.step = null; const r = await reply(s, text, kb, brain); if (r.known) return r;
    s.step = 'email'; return { out: [say("That doesn't look like an email address. Type one, such as name@example.com, or say no to stop.")], events: [] };
  }
  if (HELLO.test(text)) return { known: true, out: [say(`Hi! I can answer questions about ${kb.name}. What do you need?`)], events: [] };
  if (thanks(text)) return { known: true, out: [say("You're welcome. Ask me anything else, or say \"person\" to reach the team.")], events: [] };

  if (hasOrders && (s.step === 'order' || ORDER.test(text) || (num && (/\border\b|#/i.test(text) || words(text.replace(EMAIL, '')).length <= 1)))) {
    if (num) s.order.number = num; if (mail) s.order.email = mail;
    if (s.step === 'order' && NO.test(text)) { s.step = null; s.order = {}; return { out: [say('No problem. What else can I help with?')], events: [] }; }
    if (!(s.step === 'order' && !num && !mail)) {
      s.step = 'order'; const { number, email } = s.order;
      if (!number && !email) return { known: true, out: [say('I can check that. What are your order number and the email you used?', { hint: 'Try 10482 with sam@example.com' })], events: [] };
      if (!number) return { known: true, out: [say('Thanks. And the order number? It has 5 digits and is in your confirmation email.')], events: [] };
      if (!email) return { known: true, out: [say(`Thanks. Which email did you use for order ${number}?`)], events: [] };
      const o = kb.orders.find(o => o.number === number && o.email === email); s.order = {};
      if (o) { s.step = null; s.tries = 0; s.email = email; s.topic = 'order'; return { known: true, out: [say(`Order ${number}: ${o.status}`, { source: 'Order lookup' })], events: [] }; }
      if (++s.tries >= 2) { s.tries = 0; s.email = null; return handover(s, `could not find order ${number}`, "I still can't find a match, so a person should look."); }
      return { known: true, out: [say("I can't find an order with that number and email together. Check both and send them again.")], events: [] };
    }
    // Asked something else in the middle of an order check: answer it if we clearly can.
    s.step = null; const r = await reply(s, text, kb, brain); if (r.known) { s.order = {}; return r; }
    s.step = 'order'; s.misses = 0; return { out: [say('I need the 5-digit order number and the email you used. Say no to stop.')], events: [] };
  }

  const parts = split(text), found = [], lost = []; let near = [];
  for (const p of parts) {
    let m = await match(p, kb, brain);
    // A short follow-up such as "how much is it?" only makes sense with the last topic.
    if (!m.ok && s.topic && s.topic !== 'order' && words(p).length <= 3 && /\b(it|that|this|they|them|those|one)\b/i.test(p)) { const last = kb.articles.find(a => a.id === s.topic); if (last) { const m2 = await match(`${last.title} ${p}`, kb, brain); if (m2.ok) m = m2; } }
    if (m.ok) { if (!found.includes(m.best.a)) found.push(m.best.a); } else { lost.push(p); near.push(...m.r.slice(0, 3)); }
  }
  if (found.length) { s.misses = 0; s.topic = found.at(-1).id; const out = found.map(a => say(a.body, { source: a.title }));
    if (lost.length) out.push(say(`I don't have an answer for "${lost[0]}". Shall I ask a person?`, { choices: ['Talk to a person'] }));
    return { known: true, out, events: lost.map(q => ({ type: 'gap', q })) }; }
  s.misses++; const events = [{ type: 'gap', q: text }];
  if (s.misses >= 2) { const h = handover(s, "couldn't answer", "I don't want to guess, so I'll get a person to help."); return { ...h, events: [...events, ...h.events] }; }
  near = [...new Map(near.map(n => [n.a.id, n])).values()].slice(0, 3);
  if (near.length) return { out: [say("I'm not sure I have that answer. Is it one of these?", { choices: [...near.map(n => n.a.title), 'Talk to a person'] })], events };
  return { out: [say("I don't know that one, and I don't want to guess. Shall I ask a person?", { choices: ['Talk to a person'] })], events };
}

// Reads a pasted FAQ: "Q:" and "A:" lines, or a question on one line with its answer below.
export function parseFaq(t) {
  const out = []; let cur = null; const push = () => { if (cur?.title && cur.body.trim()) out.push({ id: 'own' + out.length, title: cur.title.slice(0, 200), body: cur.body.trim().slice(0, 1200), also: [] }); };
  for (const raw of t.replace(/\r/g, '').split('\n')) { const l = raw.trim().replace(/^[#*\-•\s]+|\*+$/g, '').trim(); if (!l) continue;
    const q = l.match(/^(?:q(?:uestion)?\s*\d*\s*[:.)-])\s*(.+)/i), a = l.match(/^(?:a(?:nswer)?\s*\d*\s*[:.)-])\s*(.+)/i), n = l.replace(/^\d+[.)]\s*/, '');
    if (q || (!a && /\?$/.test(n) && n.length < 200)) { push(); cur = { title: q ? q[1] : n, body: '' }; } else if (cur) cur.body += (cur.body ? ' ' : '') + (a ? a[1] : l); }
  push(); return out.slice(0, 60);
}
