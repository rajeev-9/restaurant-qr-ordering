// Small zero-dependency server (Node 22.13+): static files, login, database, API.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { core } from '../public/js/core.js';
import { integrations } from './integrations.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env, PORT = Number(env.PORT || 3000), DEMO = env.DEMO === '1';
const pub = path.join(root, 'public');
const dataDir = path.resolve(root, env.DATA_DIR || 'data');
const photoDir = path.join(dataDir, 'uploads');
fs.mkdirSync(photoDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, DEMO ? 'demo.db' : 'app.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
  CREATE TABLE IF NOT EXISTS tenant(slug TEXT PRIMARY KEY, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS session(token TEXT PRIMARY KEY, body TEXT NOT NULL, expires INTEGER NOT NULL);`);
const put = db.prepare('INSERT INTO tenant VALUES(?,?) ON CONFLICT(slug) DO UPDATE SET body=excluded.body');
const row = db.prepare('SELECT body FROM tenant WHERE slug=?');

const hash = p => { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + crypto.scryptSync(p, s, 32).toString('hex'); };
const verify = (p, h) => { const [s, k] = String(h).split(':'); if (!k) return false; const a = crypto.scryptSync(String(p), Buffer.from(s, 'hex'), 32), b = Buffer.from(k, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const ABC = 'abcdefghijkmnpqrstuvwxyz23456789';
const newId = (n = 10) => [...crypto.randomBytes(n)].map(b => ABC[b % 32]).join('');

let version = Date.now();
const state = { tenants: {} };
for (const r of db.prepare('SELECT slug,body FROM tenant').all()) state.tenants[r.slug] = JSON.parse(r.body);

const savePhoto = b64 => { const name = newId(20) + '.jpg'; fs.writeFileSync(path.join(photoDir, name), Buffer.from(b64, 'base64')); return 'uploads/' + name; };
const jobs = [];
function run(fn, req) {
  const touched = new Set(), emitted = [];
  const ctx = { now: Date.now(), demo: DEMO, id: newId, hash, verify, savePhoto, baseUrl: baseUrl(req), touch: s => touched.add(s), emit: j => emitted.push(j) };
  try {
    const r = fn(ctx);
    if (touched.size) { db.exec('BEGIN'); try { for (const s of touched) put.run(s, JSON.stringify(state.tenants[s])); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } version++; }
    if (emitted.length) { jobs.push(...emitted); setImmediate(drain); }
    return r;
  } catch (e) { // put memory back to what is saved
    for (const s of touched) { const r = row.get(s); if (r) state.tenants[s] = JSON.parse(r.body); else delete state.tenants[s]; }
    throw e;
  }
}
const system = (type, payload) => run(ctx => core.act(state, { role: 'system' }, type, payload, ctx));
let draining = false;
async function drain() { if (draining) return; draining = true; while (jobs.length) { const j = jobs.shift(); try { await integ.job(j); } catch (e) { console.error('job failed:', j.kind, e.message); } } draining = false; }

const baseUrl = req => { if (env.PUBLIC_URL) return env.PUBLIC_URL.replace(/\/*$/, '/'); return `http://${req?.headers.host || 'localhost:' + PORT}/`; };
const integ = integrations({ env, state, system, demo: DEMO, baseUrl });

if (!Object.keys(state.tenants).length) {
  run(ctx => { const s = DEMO ? core.seed(ctx) : core.empty(ctx, env); state.tenants = s.tenants; Object.keys(s.tenants).forEach(ctx.touch); });
  console.log(DEMO ? 'Demo data created.' : 'New empty database created.');
}

/* ---------- requests ---------- */
const hits = new Map();
const limited = (key, max, ms) => { const now = Date.now(), h = (hits.get(key) || []).filter(t => now - t < ms); h.push(now); hits.set(key, h); return h.length > max; };
setInterval(() => { const n = Date.now(); for (const [k, h] of hits) if (n - h.at(-1) > 9e5) hits.delete(k); db.prepare('DELETE FROM session WHERE expires<?').run(n); }, 6e5).unref();
const ipOf = req => env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress : req.socket.remoteAddress;
const sid = req => 'sid_' + String(req.headers['x-app'] || '').replace(/[^a-z]/g, '').slice(0, 20); // one login per screen
const cookie = req => (new RegExp(`(?:^|;\\s*)${sid(req)}=([\\w-]+)`).exec(req.headers.cookie || '') || [])[1];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const HEAD = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https: data:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'" };
const send = (res, code, body, head = {}) => { res.writeHead(code, { ...HEAD, 'content-type': 'application/json', 'cache-control': 'no-store', ...head }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const readBody = req => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', d => { n += d.length; if (n > 2e5) { no(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); req.on('error', no); });
const fail = (msg, status) => { throw Object.assign(new Error(msg), { status, user: true }); };

function actorOf(req) {
  const t = cookie(req); if (!t) return { role: 'public' };
  const r = db.prepare('SELECT body FROM session WHERE token=? AND expires>?').get(sha(t), Date.now());
  return (r && core.actorFor(state, JSON.parse(r.body))) || { role: 'public' };
}
async function api(req, res, url) {
  const p = url.pathname.slice(5), ip = ipOf(req);
  if (p === 'health') return send(res, 200, { ok: true, demo: DEMO, features: integ.features });
  if (p === 'version') return send(res, 200, { v: version });
  if (p.startsWith('hooks/')) return integ.hook(p.slice(6), req, url, req.method === 'POST' ? await readBody(req) : null, (c, b, h) => send(res, c, b, h));
  if (p === 'view') { const q = Object.fromEntries(url.searchParams); const v = run(ctx => core.view(state, q.page === 'public' ? { role: 'public' } : actorOf(req), q, ctx), req); return v === 'login' ? send(res, 401, { error: 'Please log in.' }) : send(res, 200, v); }
  if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed' });
  // JSON-only plus a SameSite cookie: other websites cannot post on a user's behalf.
  if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'JSON only' });
  let body; try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, e.status || 400, { error: 'Bad request' }); }
  if (!body || typeof body !== 'object') fail('Bad request', 400);
  const secure = baseUrl(req).startsWith('https') ? '; Secure' : '';
  if (p === 'login') {
    if (limited('login:' + ip, 10, 6e5)) fail('Too many tries. Wait 10 minutes.', 429);
    const a = run(ctx => core.auth(state, body, ctx)); if (!a) fail('Wrong login details.', 401);
    hits.delete('login:' + ip);
    const t = crypto.randomBytes(32).toString('base64url'), days = 14;
    db.prepare('INSERT INTO session VALUES(?,?,?)').run(sha(t), JSON.stringify(a), Date.now() + days * 864e5);
    return send(res, 200, { role: a.role }, { 'set-cookie': `${sid(req)}=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${days * 86400}${secure}` });
  }
  if (p === 'logout') { const t = cookie(req); if (t) db.prepare('DELETE FROM session WHERE token=?').run(sha(t)); return send(res, 200, {}, { 'set-cookie': sid(req) + '=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }
  const actor = actorOf(req);
  if (actor.role === 'public' && limited('pub:' + ip, 60, 6e4)) fail('Too many requests. Wait a minute.', 429);
  if (p === 'act') return send(res, 200, run(ctx => core.act(state, actor, String(body.type), body.payload && typeof body.payload === 'object' ? body.payload : {}, ctx), req) ?? {});
  if (p === 'pay-online') return send(res, 200, await integ.payOnline(body, req));
  return send(res, 404, { error: 'Not found' });
}
function statics(req, res, url) {
  const up = /^\/uploads\/([a-z0-9]{20}\.jpg)$/.exec(url.pathname);
  let f = up ? path.join(photoDir, up[1]) : path.normalize(path.join(pub, decodeURIComponent(url.pathname)));
  if (!up && f !== pub && !f.startsWith(pub + path.sep)) return send(res, 403, { error: 'Forbidden' });
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) return send(res, 404, 'Page not found', { 'content-type': 'text/plain' });
  res.writeHead(200, { ...HEAD, 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': up ? 'public, max-age=31536000, immutable' : 'no-cache' });
  fs.createReadStream(f).pipe(res);
}
http.createServer(async (req, res) => {
  try { const url = new URL(req.url, 'http://x'); if (url.pathname.startsWith('/api/')) await api(req, res, url); else statics(req, res, url); }
  catch (e) { const known = e.user || e.status; if (!known) console.error(e); if (!res.headersSent) send(res, e.status || (known ? 400 : 500), { error: known ? e.message : 'Something went wrong.' }); }
}).listen(PORT, () => console.log(`Running at http://localhost:${PORT}${DEMO ? '  (demo)' : ''}`));

const tick = () => { try { run(ctx => core.tick(state, ctx)); } catch (e) { console.error('tick', e); } };
tick(); setInterval(tick, 60000);
