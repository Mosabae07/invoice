// Runs the demo on your own computer: npm start, then open http://localhost:3000
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import think from '../api/think.js';
const root = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'public'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' };
export const server = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  res.status = c => (res.statusCode = c, res); res.json = o => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
  if (p === '/api/think') { let s = ''; for await (const c of req) if ((s += c).length > 2e5) return res.status(413).json({ error: 'Too much text.' }); try { req.body = s ? JSON.parse(s) : {}; } catch { return res.status(400).json({ error: 'Send JSON.' }); } return think(req, res); }
  const f = path.join(root, p === '/' ? 'index.html' : p); if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.status(404).end('Not found');
  res.setHeader('content-type', TYPES[path.extname(f)] || 'text/plain'); fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 3000, '127.0.0.1', () => console.log(`Open http://localhost:${server.address().port}`));
