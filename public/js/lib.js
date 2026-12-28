// Shared browser helpers: safe HTML templates, formatting, dialogs and the data client.
import qrcode from './qrcode.mjs';

/* ---------- safe templates: every ${value} is escaped unless it is html`` itself ---------- */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
const out = v => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : v === false || v == null || v === true ? '' : esc(v);
export const html = (st, ...v) => new Safe(st.reduce((a, s, i) => a + out(v[i - 1]) + s));
export const raw = s => new Safe(s);
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const render = (el, tpl) => { const s = out(tpl); if (el && el.__h !== s) { el.innerHTML = s; el.__h = s; } };

/* ---------- formatting (Indian rupees, Indian time) ---------- */
export const rs = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const TZ = { timeZone: 'Asia/Kolkata' };
export const fdate = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...TZ });
export const fdateY = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...TZ });
export const ftime = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', ...TZ });
export const ago = (t, now = Date.now()) => { const m = Math.max(0, Math.floor((now - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : Math.floor(m / 1440) + ' d'; };
export const initials = n => String(n).trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
export const waLink = (phone, text) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
export const upiLink = (vpa, name, amount, note) => `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(name)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
export const qr = (text, label = 'QR code') => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return raw(q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }).replace('<svg', `<svg role="img" aria-label="${esc(label)}" class="qr"`)); };
export const pageUrl = p => new URL(p, location.href).href;

export function csv(name, head, rows) {
  // A leading = + - @ would run as a formula in Excel, so it is neutralised.
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* Phone photos are 3-10 MB. This makes a small JPEG so the menu opens fast on mobile data. */
export async function shrinkPhoto(file, max) {
  let im; try { im = await createImageBitmap(file); } catch { throw new Error('This file is not a photo we can read. Use a JPG or PNG.'); }
  for (let side = 720; side >= 240; side -= 120) {
    const k = Math.min(1, side / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    for (const q of [.82, .7, .58]) { const d = c.toDataURL('image/jpeg', q); if (d.length <= max) return d; }
  }
  throw new Error('This photo is too detailed. Try another one.');
}

/* ---------- toast + dialog ---------- */
export function toast(msg, bad) {
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg; box.append(t); setTimeout(() => t.remove(), bad ? 5000 : 3000);
}
export function dialog(title, body, onSubmit) {
  const d = document.createElement('dialog');
  d.innerHTML = out(html`<form method="dialog" novalidate><header><h2>${title}</h2><button type="button" class="x" aria-label="Close">×</button></header><div class="dbody">${body}</div><p class="err" role="alert"></p></form>`);
  document.body.append(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('close', () => d.remove());
  $('.x', d).onclick = close;
  d.addEventListener('mousedown', e => { if (e.target === d) close(); });
  $('form', d).onsubmit = async e => {
    e.preventDefault(); if (!onSubmit) return close();
    const f = e.target; if (!f.checkValidity()) { f.reportValidity(); return; }
    const b = $('[type=submit]', f); if (b) b.disabled = true; $('.err', d).textContent = '';
    try { if (await onSubmit(formData(f), d) !== false) close(); } catch (er) { $('.err', d).textContent = er.message; }
    if (b) b.disabled = false;
  };
  return d;
}
export const formData = f => { const o = Object.fromEntries(new FormData(f)); $$('input[type=checkbox][name]', f).forEach(c => { o[c.name] = c.checked; }); return o; };
export const field = (label, name, attrs = '', hint = '') => html`<label class="f"><span>${label}</span><input name="${name}" ${raw(attrs)}>${hint && html`<small>${hint}</small>`}</label>`;
export const select = (label, name, opts, val) => html`<label class="f"><span>${label}</span><select name="${name}">${opts.map(([v, t]) => html`<option value="${v}" ${raw(String(v) === String(val) ? 'selected' : '')}>${t}</option>`)}</select></label>`;

const APP = (location.pathname.split('/').pop() || 'index').replace(/\W.*/, ''); // each screen keeps its own login
/* ---------- data client: real server if there is one, otherwise a demo inside this browser ---------- */
export async function connect(core) {
  let srv = null;
  if (!location.hostname.endsWith('.github.io')) try { const r = await fetch('api/health', { cache: 'no-store' }); if (r.ok && (r.headers.get('content-type') || '').includes('json')) srv = await r.json(); } catch { /* static hosting */ }
  return srv ? remote(srv) : local(core);
}
function remote(srv) {
  const call = async (path, body) => {
    let r; try { r = await fetch('api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': APP }, body: JSON.stringify(body) } : { cache: 'no-store', headers: { 'x-app': APP } }); } catch { throw new Error('No connection. Check the internet and try again.'); }
    const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; } return j;
  };
  return {
    demo: srv.demo, server: true, features: srv.features || {}, call,
    login: b => call('login', b), logout: () => call('logout', {}),
    view: (p = {}) => call('view?' + new URLSearchParams(p)),
    act: (type, payload = {}) => call('act', { type, payload }),
    watch(fn) {
      let last; const go = async () => { if (document.visibilityState === 'visible') try { const { v } = await call('version'); if (last !== undefined && v !== last) fn(); last = v; } catch { /* retried */ } };
      go(); setInterval(go, 2500); document.addEventListener('visibilitychange', go);
    },
  };
}
function local(core) {
  const K = core.key + ':state', S = core.key + ':session:' + APP, mem = {};
  const get = k => { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { if (get(k) !== null) throw new Error('This demo has no space left in the browser. Remove some photos and try again.'); mem[k] = v; } };
  const listeners = []; const ping = () => listeners.forEach(f => f());
  const ctx = () => ({
    now: Date.now(), demo: true, baseUrl: new URL('.', location.href).href, touch() {}, emit() {},
    id: (n = 10) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''),
    hash: p => 'demo:' + p, verify: (p, h) => h === 'demo:' + p,
  });
  const load = () => { try { const s = JSON.parse(get(K)); if (s && s.v === core.version) return s; } catch { /* reseed */ } const s = core.seed(ctx()); s.v = core.version; set(K, JSON.stringify(s)); return s; };
  const save = s => { set(K, JSON.stringify(s)); };
  const session = () => { try { return JSON.parse(sessionStorage.getItem(S) || get(S)); } catch { return null; } };
  const actor = (s, pub) => (!pub && session() && core.actorFor(s, session())) || { role: 'public' };
  const tick = () => { const s = load(); const before = JSON.stringify(s); core.tick(s, ctx()); if (JSON.stringify(s) !== before) { save(s); ping(); } };
  const need401 = r => { if (r === 'login') { const e = new Error('Please log in.'); e.status = 401; throw e; } return r; };
  setTimeout(tick, 50); setInterval(tick, 20000);
  addEventListener('storage', e => { if (e.key === K) ping(); });
  return {
    demo: true, server: false, features: {},
    async login(b) { const s = load(), a = core.auth(s, b, ctx()); if (!a) throw new Error('Wrong login details.'); sessionStorage.setItem(S, JSON.stringify(a)); set(S, JSON.stringify(a)); return { role: a.role }; },
    async logout() { sessionStorage.removeItem(S); try { localStorage.removeItem(S); } catch { /* private mode */ } },
    async view(p = {}) { const s = load(); return need401(core.view(s, actor(s, p.page === 'public'), p, ctx())); },
    async act(type, payload = {}) { const s = load(); const r = core.act(s, actor(s), type, JSON.parse(JSON.stringify(payload)), ctx()); save(s); ping(); return JSON.parse(JSON.stringify(r ?? {})); },
    watch(fn) { listeners.push(fn); },
    reset() { const s = core.seed(ctx()); s.v = core.version; save(s); ping(); },
  };
}
