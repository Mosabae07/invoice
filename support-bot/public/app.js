import { SHOP } from './shop.js'; import { reply, fresh, units, parseFaq, unpack } from './bot.js';
const $ = s => document.querySelector(s), KEY = 'support-bot-1';
const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? n.addEventListener(k.slice(2), v) : k in n && k !== 'list' ? n[k] = v : n.setAttribute(k, v); n.append(...kids.flat().filter(x => x != null && x !== false)); return n; };
const starter = () => ({ name: SHOP.name, own: false, articles: structuredClone(SHOP.articles), packed: null, chat: [], bot: fresh(), gaps: [], tickets: [], tab: 'inbox', n: 1 });
let S, vecs = {}, busy = false, offline = false, base = {};
try { S = { ...starter(), ...JSON.parse(localStorage.getItem(KEY) || 'null') }; } catch { S = starter(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private window: the demo still works until it is closed */ } };

// The server runs the two language models. If it can't be reached, the bot falls back to matching words.
async function think(body) { const r = await fetch('api/think', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.json(); }
const brain = { embed: async q => { try { const v = unpack((await think({ texts: [q] })).vecs[0]); offline = false; return v; } catch { offline = true; return null; } }, check: async (q, lists) => { try { return (await think({ q, lists })).scores; } catch { return null; } } };
const clip = a => units(a).map(t => t.slice(0, 700)).slice(0, 20);
async function learn(list) { const all = list.flatMap(a => clip(a).map(t => [a.id, t])), got = {}; for (let i = 0; i < all.length; i += 64) { const part = all.slice(i, i + 64), { vecs: v } = await think({ texts: part.map(x => x[1]) }); part.forEach(([id], k) => (got[id] ??= []).push(v[k])); } S.packed = { ...(S.packed || {}), ...got }; load(); }
const load = () => { vecs = {}; for (const a of S.articles) { const p = S.packed?.[a.id] || (!S.own && base[a.id]); if (p) vecs[a.id] = p.map(unpack); } };
const kb = () => ({ name: S.name, articles: S.articles, vecs, orders: S.own ? [] : SHOP.orders });

/* Customer side */
const hello = () => ({ who: 'bot', text: `Hi, I'm the ${S.name} bot. Ask me anything. If I don't know, I'll say so and get a person.` });
function drawChat() {
  $('#shop').textContent = S.name; $('#intro').textContent = S.own ? `It only knows the ${S.articles.length} answers you gave it. Ask it something, or try to catch it out.` : 'Ask Tidewell Coffee a question. It only uses answers the shop wrote, and gets a person when it isn\'t sure.';
  if (!S.chat.length) S.chat.push(hello());
  const log = $('#log'); log.replaceChildren(...S.chat.map(bubble)); const last = S.chat.at(-1); if (last?.choices) log.append(el('div', { className: 'picks' }, last.choices.map(c => el('button', { type: 'button', onclick: () => send(c) }, c))));
  if (busy) log.append(el('p', { className: 'wait' }, 'Checking the answers…')); log.scrollTop = log.scrollHeight;
  const tries = S.own ? S.articles.slice(0, 3).map(a => a.title).concat('Can I talk to a real person?') : SHOP.tries; $('#tries').hidden = S.chat.length > 1; $('#tries').replaceChildren(...tries.map(t => el('button', { type: 'button', onclick: () => send(t) }, t)));
}
const bubble = m => el('div', { className: `msg ${m.who}` }, m.who === 'team' && el('small', {}, 'A person from the team'), m.text, m.source && el('small', {}, m.source === 'Order lookup' ? 'From the order system' : `From: ${m.source}`), m.hint && el('small', {}, m.hint));
async function send(text) {
  text = text.trim(); if (!text || busy) return; S.chat.push({ who: 'you', text }); busy = true; drawChat();
  const run = S, start = Date.now(); let r; try { r = await reply(S.bot, text, kb(), brain); } catch (e) { console.error(e); r = { out: [{ text: 'Something went wrong. Please send that again.' }], events: [] }; }
  await new Promise(f => setTimeout(f, Math.max(0, 350 - (Date.now() - start)))); busy = false; if (run !== S) return drawChat();
  for (const m of r.out) S.chat.push({ who: 'bot', ...m });
  for (const e of r.events) { if (e.type === 'gap') { const g = S.gaps.find(x => x.q.toLowerCase() === e.q.toLowerCase()); g ? g.times++ : S.gaps.unshift({ id: S.n++, q: e.q, times: 1 }); } if (e.type === 'ticket') { S.tickets.unshift({ id: S.n++, email: e.email, reason: e.reason, upto: S.chat.length, open: true }); S.tab = 'inbox'; } }
  save(); drawChat(); drawSide();
}
$('#say').addEventListener('submit', e => { e.preventDefault(); const t = $('#text'); const v = t.value; if (busy || !v.trim()) return; t.value = ''; send(v); t.focus(); });
$('#again').addEventListener('click', () => { S.chat = []; S.bot = fresh(); S.tickets = S.tickets.map(t => ({ ...t, lines: t.lines || lines(t) })); save(); drawChat(); drawSide(); $('#text').focus(); });
document.querySelectorAll('#views button').forEach(b => b.addEventListener('click', () => view(b.dataset.v)));
function view(v) { document.body.dataset.view = v; document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); if (v === 'chat') $('#log').scrollTop = 1e6; }

/* Team side */
const lines = t => S.chat.slice(Math.max(0, t.upto - 9), t.upto).map(m => ({ who: m.who, text: m.text }));
let note = '', editing = null, pasting = false;
const go = tab => { S.tab = tab; editing = null; pasting = false; note = ''; save(); drawSide(); };
function drawSide() {
  const open = S.tickets.filter(t => t.open).length, names = [['inbox', `Inbox${open ? ` (${open})` : ''}`], ['gaps', `Not answered${S.gaps.length ? ` (${S.gaps.length})` : ''}`], ['answers', 'Answers']];
  $('#tabs').replaceChildren(...names.map(([k, n]) => el('button', { type: 'button', 'aria-pressed': S.tab === k, onclick: () => go(k) }, n))); document.querySelector('#views [data-v=desk]').textContent = `Team${open + S.gaps.length ? ` (${open + S.gaps.length})` : ''}`;
  $('#side').replaceChildren(...[note && el('p', { id: 'note', role: 'status' }, note), ...(pasting ? paste() : { inbox, gaps, answers }[S.tab]())].filter(Boolean)); document.querySelectorAll('.talk').forEach(t => { t.scrollTop = t.scrollHeight; });
}
function inbox() {
  if (!S.tickets.length) return [el('h3', {}, 'No one is waiting'), el('p', { className: 'lead' }, 'When the bot isn\'t sure, or the customer asks for a person, the chat arrives here with the reason. Try "Can I talk to a real person?"')];
  return S.tickets.map(t => { const box = el('textarea', { id: `r${t.id}`, placeholder: 'Write a reply' }); return el('div', { className: 'item' }, el('div', {}, el('b', {}, t.email), el('p', { className: t.open ? 'why' : '' }, t.open ? `Why: ${t.reason}` : 'Closed')),
    el('ul', { className: 'talk', tabIndex: 0, 'aria-label': `Chat with ${t.email}` }, (t.lines || lines(t)).map(m => el('li', {}, el('b', {}, { you: 'Customer: ', bot: 'Bot: ', team: 'Team: ' }[m.who]), m.text))),
    t.open && !t.lines && el('div', {}, el('label', { htmlFor: `r${t.id}` }, 'Your reply'), box),
    t.open && el('div', { className: 'row' }, !t.lines && el('button', { className: 'main', type: 'button', onclick: () => { const v = box.value.trim(); if (!v) return box.focus(); S.chat.push({ who: 'team', text: v }); t.upto = S.chat.length; note = 'Sent. It now shows in the customer\'s chat.'; save(); drawChat(); drawSide(); } }, 'Send reply'), el('button', { type: 'button', onclick: () => { t.lines ??= lines(t); t.open = false; note = ''; save(); drawSide(); } }, 'Close'))); });
}
function gaps() {
  if (!S.gaps.length) return [el('h3', {}, 'Nothing missing yet'), el('p', { className: 'lead' }, 'Questions the bot couldn\'t answer are listed here, so you can add the answer once. Try "Do you sell coffee machines?"')];
  return S.gaps.map(g => { if (editing !== g.id) return el('div', { className: 'item' }, el('b', {}, g.q), g.times > 1 && el('p', {}, `Asked ${g.times} times`), el('div', { className: 'row' }, el('button', { className: 'main', type: 'button', onclick: () => { editing = g.id; note = ''; drawSide(); $('#side select').focus(); } }, 'Teach the bot'), el('button', { type: 'button', onclick: () => { S.gaps = S.gaps.filter(x => x !== g); save(); drawSide(); } }, 'Ignore')));
    const err = el('p', { className: 'err', role: 'alert' }), body = el('textarea', { id: 'newbody' }), wrap = el('div', {}, el('label', { htmlFor: 'newbody' }, 'The answer'), body), pick = el('select', { id: 'pick', onchange: () => { wrap.hidden = pick.value !== ''; } }, el('option', { value: '' }, 'Write a new answer'), S.articles.map(a => el('option', { value: a.id }, a.title)));
    const go = el('button', { className: 'main' }, 'Save');
    return el('form', { className: 'item', onsubmit: async e => { e.preventDefault(); let a = S.articles.find(x => x.id === pick.value); if (!a && !body.value.trim()) { err.textContent = 'Write the answer first.'; return body.focus(); } go.disabled = true; go.textContent = 'Learning…';
      const next = a ? { ...a, also: [...(a.also || []), g.q] } : { id: 'new' + S.n++, title: g.q, body: body.value.trim().slice(0, 1200), also: [] };
      try { await learn([next]); } catch { err.textContent = 'The server didn\'t answer. Try again.'; go.disabled = false; go.textContent = 'Save'; return; }
      S.articles = a ? S.articles.map(x => x.id === a.id ? next : x) : [...S.articles, next]; load(); S.gaps = S.gaps.filter(x => x !== g); editing = null; note = 'Learned. Ask the same question again and the bot will know.'; save(); drawSide(); } },
      el('b', {}, g.q), el('div', {}, el('label', { htmlFor: 'pick' }, 'Which answer fits?'), pick), wrap, err, el('div', { className: 'row' }, go, el('button', { type: 'button', onclick: () => { editing = null; drawSide(); } }, 'Cancel'))); });
}
function answers() {
  return [el('div', { className: 'form' }, el('h3', {}, `${S.articles.length} answers`), el('p', { className: 'lead' }, 'This is everything the bot knows. Change one and it uses the new wording straight away.'), el('div', { className: 'row' }, el('button', { className: 'main', type: 'button', onclick: () => { pasting = true; note = ''; drawSide(); $('#bizname').focus(); } }, 'Use my own FAQ'), (S.own || S.packed) && el('button', { type: 'button', onclick: () => { S = starter(); S.tab = 'answers'; load(); note = 'Tidewell Coffee is back.'; save(); drawChat(); drawSide(); } }, 'Reset the demo'))),
    ...S.articles.map(a => { const t = el('input', { id: `t${a.id}`, value: a.title, maxLength: 200 }), b = el('textarea', { id: `b${a.id}`, value: a.body, maxLength: 1200 }), err = el('p', { className: 'err', role: 'alert' }), ok = el('button', { className: 'main' }, 'Save');
      return el('details', {}, el('summary', {}, a.title), el('div', {}, el('form', { className: 'form', onsubmit: async e => { e.preventDefault(); if (!t.value.trim() || !b.value.trim()) { err.textContent = 'Fill in both boxes.'; return; } const next = { ...a, title: t.value.trim(), body: b.value.trim() }; ok.disabled = true; try { await learn([next]); } catch { err.textContent = 'The server didn\'t answer. Try again.'; ok.disabled = false; return; } S.articles = S.articles.map(x => x.id === a.id ? next : x); load(); note = 'Saved. The bot uses the new wording now.'; save(); drawSide(); $('#side').scrollTop = 0; } }, el('div', {}, el('label', { htmlFor: t.id }, 'Question'), t), el('div', {}, el('label', { htmlFor: b.id }, 'Answer'), b), err, el('div', { className: 'row' }, ok, S.articles.length > 1 && el('button', { type: 'button', onclick: () => { S.articles = S.articles.filter(x => x.id !== a.id); load(); note = 'Removed.'; save(); drawSide(); } }, 'Remove'))))); })];
}
function paste() {
  const name = el('input', { id: 'bizname', maxLength: 60, autocomplete: 'off' }), faq = el('textarea', { id: 'faq', rows: 12, maxLength: 30000, placeholder: 'Do you repair iPhone screens?\nYes, most screens take 40 minutes and cost from $60.\n\nIs there a warranty?\nEvery repair is covered for 6 months.' }), err = el('p', { className: 'err', role: 'alert' }), ok = el('button', { className: 'main' }, 'Build my bot');
  return [el('form', { className: 'form', onsubmit: async e => { e.preventDefault(); const list = parseFaq(faq.value).slice(0, 40); if (!name.value.trim()) { err.textContent = 'Add the business name.'; return name.focus(); } if (!list.length) { err.textContent = 'I couldn\'t find any questions. Put each question on its own line, ending in a question mark, with the answer below it.'; return faq.focus(); }
    ok.disabled = true; ok.textContent = `Learning ${list.length} answers…`; const old = S; S = { ...starter(), name: name.value.trim(), own: true, articles: list, packed: {}, tab: 'answers' }; try { await learn(list); } catch { S = old; load(); err.textContent = 'The server didn\'t answer. Try again.'; ok.disabled = false; ok.textContent = 'Build my bot'; return; }
    pasting = false; note = `Done. The bot now knows ${list.length} ${list.length === 1 ? 'answer' : 'answers'} about ${S.name}.`; save(); drawChat(); drawSide(); } },
    el('h3', {}, 'Use your own FAQ'), el('p', { className: 'lead' }, 'Paste the questions and answers from your website. Leave out anything private.'), el('div', {}, el('label', { htmlFor: 'bizname' }, 'Business name'), name), el('div', {}, el('label', { htmlFor: 'faq' }, 'Questions and answers'), faq), err, el('div', { className: 'row' }, ok, el('button', { type: 'button', onclick: () => { pasting = false; drawSide(); } }, 'Cancel')))];
}

drawChat(); drawSide();
base = await fetch('shop-vectors.json').then(r => r.json()).catch(() => ({})); load();
// Wake the models while the visitor reads, so the first answer is quick.
think({ q: 'hello', lists: [['hello']] }).catch(() => {}); think({ texts: ['hello'] }).catch(() => {});
