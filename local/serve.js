// Runs the same app on your own computer: npm start, then open http://localhost:3000
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(path.dirname(fileURLToPath(import.meta.url))), root = path.join(here, 'public');
if (fs.existsSync(path.join(here, '.env'))) process.loadEnvFile(path.join(here, '.env'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.pdf': 'application/pdf', '.gz': 'application/octet-stream' };
const API = Object.fromEntries(await Promise.all(['status', 'process', 'ai', 'send'].map(async n => [n, (await import(`../api/${n}.js`)).default])));
export const server = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), api = p.match(/^\/api\/(\w+)$/)?.[1];
  res.status = c => (res.statusCode = c, res); res.json = o => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
  if (api && API[api]) { let s = ''; for await (const c of req) { s += c; if (s.length > 5e6) return res.status(413).json({ error: 'The file is over 3 MB.' }); } try { req.body = s ? JSON.parse(s) : {}; } catch { return res.status(400).json({ error: 'Send JSON.' }); } return API[api](req, res); }
  const f = path.join(root, p === '/' ? 'index.html' : p);
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.status(404).end('Not found');
  res.setHeader('content-type', TYPES[path.extname(f)] || 'text/plain'); fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 3000, '127.0.0.1', () => console.log(`Open http://localhost:${server.address().port}`));
