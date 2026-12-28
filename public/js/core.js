// Restaurant ordering rules. The same file runs on the server (real use) and in the browser (demo).
const DAY = 864e5, IST = 5.5 * 36e5, T = 'main';
export const dayKey = t => new Date(t + IST).toISOString().slice(0, 10);
export const FLOW = ['new', 'accepted', 'preparing', 'ready', 'served'];
export const LABEL = { new: 'New order', accepted: 'Accepted', preparing: 'Preparing', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' };
const bad = m => { throw Object.assign(new Error(m), { user: true, status: 400 }); };
const text = (v, max, name, req = true) => { const s = String(v ?? '').trim().slice(0, max); if (req && !s) bad(`Enter ${name}.`); return s; };
const phone = v => { const s = String(v ?? '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''); if (!/^[6-9]\d{9}$/.test(s)) bad('Enter a 10-digit mobile number.'); return s; };
const num = (v, name, min = 0, max = 1e5) => { const n = Number(v); if (v === '' || v == null || !Number.isFinite(n) || n < min || n > max) bad(`Check ${name}.`); return Math.round(n); };
const pass = v => { const s = String(v ?? ''); if (s.length < 8) bad('Use a password of at least 8 characters.'); return s; };
/* A photo is an https link, a file this server saved, or a new upload (small JPEG made by the browser). */
const photo = (v, old, ctx) => {
  const s = String(v ?? '').trim(); if (!s.startsWith('data:')) return s && s === old ? s : url(s);
  if (s === old) return s; // demo: unchanged
  if (s.length > 180000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(s)) bad('This photo could not be used. Try another JPG or PNG.');
  return ctx.savePhoto ? ctx.savePhoto(s.slice(s.indexOf(',') + 1)) : s;
};
const url = v => { const s = String(v ?? '').trim(); if (!s) return ''; if (!/^https:\/\/[^\s"'<>]{4,300}$/.test(s)) bad('Photo link must start with https://'); return s; };
export const ARTS = ['skewer', 'pizza', 'coffee', 'burger', 'pasta', 'fries', 'bowl', 'bread', 'sweet'];

/* One place decides every price. The phone's own numbers are never trusted. */
export function price(r, p, now) {
  if (!Array.isArray(p.items) || !p.items.length) bad('Your order is empty.'); if (p.items.length > 40) bad('Too many items.');
  const items = p.items.map(i => {
    const m = r.menu.find(x => x.id === i.id) || bad('A dish is no longer on the menu.'); if (!m.available) bad(`${m.name} is sold out. Please remove it.`);
    const opts = [...new Set(Array.isArray(i.opts) ? i.opts : [])].map(o => m.options.find(x => x.id === o) || bad('A topping is no longer available.'));
    return { id: m.id, name: m.name, qty: num(i.qty, 'the quantity', 1, 30), opts: opts.map(o => o.name), price: m.price + opts.reduce((a, o) => a + o.price, 0), base: m.price };
  });
  const subtotal = items.reduce((a, i) => a + i.price * i.qty, 0); let discount = 0, coupon;
  if (p.code) {
    const mob = phone(p.phone); coupon = r.coupons.find(c => c.code === String(p.code).trim().toUpperCase() && c.phone === mob); if (!coupon) bad('This offer code does not match your number.');
    if (coupon.used || coupon.expires < now) bad('This offer code is used or has expired.');
    const it = items.find(i => i.id === coupon.menuId) || bad(`This offer is for ${coupon.name}. Add it to your order.`); discount = Math.round(it.base * coupon.pct / 100);
  }
  const fee = p.type === 'delivery' ? r.deliveryFee : 0;
  return { items, subtotal, discount, fee, total: subtotal - discount + fee, coupon };
}
export const taxIn = (r, total) => r.gstin ? total - total / (1 + r.gstRate / 100) : 0;
export const openOrders = (r, table) => r.orders.filter(o => o.table === table && !o.closed && o.status !== 'cancelled');
const pub = o => ({ no: o.no, token: o.token, type: o.type, table: o.table, items: o.items, subtotal: o.subtotal, discount: o.discount, fee: o.fee, total: o.total, status: o.status, pay: { status: o.pay.status, utr: o.pay.utr }, at: o.at, times: o.times, eta: o.eta, reason: o.reason, offers: o.offers });

function event(r, ctx, type, data) {
  const e = { id: ctx.id(12), type, at: ctx.now, data, tries: 0, status: ctx.demo ? 'demo' : 'pending' }; r.events.unshift(e); r.events.length = Math.min(r.events.length, 300);
  if (!ctx.demo) ctx.emit({ kind: 'n8n', id: e.id });
}
function markPaid(r, ctx, o, mode, ref, by) {
  if (o.pay.status === 'paid') return; if (o.status === 'cancelled') { if (mode !== 'Online') bad('This order was cancelled.'); o.refund = true; } // money came in after a cancel: show it, never lose it
  if (ref && r.orders.some(x => x !== o && x.pay.status === 'paid' && x.pay.ref === ref)) bad('This payment reference is already used.');
  o.pay = { ...o.pay, status: 'paid', mode, ref: ref || '', at: ctx.now, by }; if (o.type !== 'table' && o.status === 'served') o.closed = true; event(r, ctx, 'order.paid', { order: o.no, total: o.total, mode });
}
const blank = o => ({ name: '', tagline: '', city: '', address: '', phone: '', hours: '11 am to 11 pm, every day', upi: '', gstin: '', gstRate: 5, deliveryFee: 40, minDelivery: 200, prep: 20, offerPct: 20, offerDays: 30, open: true, delivery: true, takeaway: true, tables: [], menu: [], orders: [], calls: [], customers: [], coupons: [], events: [], users: [], nextNo: 101, archived: {}, ...o });

const PERM = {
  public: ['order.place', 'order.utr', 'order.demoPay', 'order.offers', 'waiter.call', 'price'],
  kitchen: ['order.status', 'menu.available'],
  waiter: ['order.status', 'order.pay', 'call.done', 'table.close', 'order.cancel'],
  manager: ['order.status', 'menu.available', 'order.pay', 'call.done', 'table.close', 'order.cancel', 'menu.save', 'menu.delete', 'tables.set', 'table.newcode', 'settings.save', 'staff.add', 'staff.toggle', 'customer.offers', 'event.retry', 'restaurant.open'],
  system: ['event.status', 'order.online', 'optout'],
};
export const core = {
  key: 'plateqr', version: 2,
  empty(ctx, env) {
    if (String(env.OWNER_PASSWORD || '').length < 10) throw new Error('First start: set OWNER_LOGIN and OWNER_PASSWORD (10+ characters) in .env');
    const r = blank({ name: env.RESTAURANT_NAME || 'My Restaurant' }); r.users.push({ id: ctx.id(), login: String(env.OWNER_LOGIN || 'owner').toLowerCase(), name: 'Manager', role: 'manager', pass: ctx.hash(env.OWNER_PASSWORD), active: true });
    r.tables = Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), code: ctx.id(12) })); r.menu = seedMenu(ctx).slice(0, 3); return { tenants: { [T]: r } };
  },
  auth(s, c, ctx) { const u = s.tenants[T].users.find(x => x.login === String(c.login || '').trim().toLowerCase() && x.active); return u && ctx.verify(c.password, u.pass) ? { role: u.role, userId: u.id } : null; },
  actorFor(s, a) { const u = s.tenants[T].users.find(x => x.id === a.userId && x.active); return u ? { role: u.role, name: u.name, userId: u.id } : null; },
  view(s, a, p, ctx) {
    const r = s.tenants[T];
    if (p.page === 'public') {
      const v = { name: r.name, tagline: r.tagline, city: r.city, address: r.address, phone: r.phone, hours: r.hours, open: r.open, delivery: r.delivery, takeaway: r.takeaway, deliveryFee: r.deliveryFee, minDelivery: r.minDelivery, upi: r.upi, gst: !!r.gstin, offerPct: r.offerPct, menu: r.menu };
      if (p.t) { const t = r.tables.find(x => x.code === p.t); if (!t) bad('This table code is old or wrong. Please ask the staff.'); v.table = t.id; v.waiting = r.calls.some(c => c.table === t.id && !c.done); }
      if (p.o) v.orders = String(p.o).split(',').slice(0, 10).map(k => r.orders.find(o => o.token === k)).filter(o => o && (!p.t || !o.closed)).map(pub);
      return v;
    }
    if (a.role === 'public') return 'login';
    const { users, customers, coupons, events, ...rest } = r, me = { role: a.role, me: a.name, now: ctx.now };
    if (a.role === 'kitchen') return { ...me, name: r.name, menu: r.menu, orders: r.orders.filter(o => !['served', 'cancelled'].includes(o.status)).map(({ no, token, type, table, items, status, at, note, times }) => ({ no, token, type, table, items, status, at, note, times })) }; // no money or phone numbers
    if (a.role === 'waiter') return { ...me, ...rest, orders: r.orders.filter(o => !o.closed) };
    return { ...me, ...rest, customers, coupons, events, users: users.map(({ pass: _, ...u }) => u) };
  },
  act(s, a, type, p, ctx) {
    const isPub = PERM.public.includes(type);
    if (!isPub && !PERM[a.role]?.includes(type)) throw Object.assign(new Error(a.role === 'public' ? 'Please log in.' : 'Your login cannot do this.'), { user: true, status: a.role === 'public' ? 401 : 403 });
    const r = s.tenants[T], find = k => r.orders.find(o => o.token === k) || bad('Order not found.');
    if (type === 'price') { const { coupon: _, ...x } = price(r, p, ctx.now); return x; }
    ctx.touch(T);
    switch (type) {
      case 'order.place': {
        if (!r.open) bad('The kitchen is closed now.');
        const again = p.key && r.orders.find(o => o.key === String(p.key)); if (again) return pub(again); // double tap or retry
        if (!['table', 'takeaway', 'delivery'].includes(p.type)) bad('Choose table, takeaway or delivery.');
        let table; if (p.type === 'table') table = (r.tables.find(t => t.code === p.t) || bad('Please scan the QR code on your table again.')).id; else if (!r[p.type]) bad(`${p.type === 'delivery' ? 'Delivery' : 'Takeaway'} is off right now.`);
        const c = price(r, p, ctx.now), cust = { name: text(p.name, 60, 'your name', p.type !== 'table'), phone: p.phone || p.type !== 'table' || p.offers ? phone(p.phone) : '', address: p.type === 'delivery' ? text(p.address, 250, 'the delivery address') : '' };
        if (p.type === 'delivery' && c.subtotal < r.minDelivery) bad(`Delivery starts from ₹${r.minDelivery}.`);
        const o = { no: r.nextNo++, token: ctx.id(20), key: text(p.key, 40, '', false), type: p.type, table, items: c.items, subtotal: c.subtotal, discount: c.discount, fee: c.fee, total: c.total, status: 'new', pay: { status: 'pending' }, customer: cust, note: text(p.note, 200, '', false), offers: !!p.offers, at: ctx.now, times: { new: ctx.now }, eta: r.prep, closed: false };
        r.orders.unshift(o); if (c.coupon) c.coupon.used = o.no;
        let offer; if (cust.phone) {
          let k = r.customers.find(x => x.phone === cust.phone); if (!k) r.customers.push(k = { phone: cust.phone, name: cust.name, offers: false, count: 0, spent: 0, dishes: {} });
          if (cust.name) k.name = cust.name; if (p.offers) { k.offers = true; k.consentAt = ctx.now; } k.count++; k.spent += o.total; k.last = ctx.now; c.items.forEach(i => { k.dishes[i.id] = (k.dishes[i.id] || 0) + i.qty; });
          if (p.offers) offer = makeOffer(r, ctx, k); // only with a yes on this order
        }
        event(r, ctx, 'order.created', { order: o.no, date: new Date(ctx.now + IST).toISOString().slice(0, 16).replace('T', ' '), type: o.type, table: table || '', items: o.items.map(i => `${i.qty} x ${i.name}${i.opts.length ? ` (${i.opts.join(', ')})` : ''}`).join('; '), total: o.total, name: cust.name, phone: p.offers ? cust.phone : '', offers: p.offers ? 'Yes' : 'No', offerText: offer || '' });
        return pub(o);
      }
      case 'order.utr': { const o = find(p.o), utr = String(p.utr || '').replace(/\s/g, ''); if (!/^\d{12}$/.test(utr)) bad('Enter the 12-digit UTR number from your UPI app.'); if (o.pay.status === 'paid') bad('Already paid.'); if (r.orders.some(x => x !== o && (x.pay.utr === utr || x.pay.ref === utr))) bad('This UTR is already used.'); o.pay = { status: 'submitted', utr }; return {}; }
      case 'order.demoPay': if (!ctx.demo) bad('Not available.'); markPaid(r, ctx, find(p.o), 'Online', 'demo_' + ctx.id(8), 'Online'); return {};
      case 'order.offers': { const o = find(p.o), k = r.customers.find(x => x.phone === o.customer.phone); if (k) k.offers = false; o.offers = false; return {}; }
      case 'waiter.call': { const t = r.tables.find(x => x.code === p.t) || bad('Please scan the QR code on your table again.'); if (!r.calls.some(c => c.table === t.id && !c.done)) r.calls.unshift({ id: ctx.id(), table: t.id, reason: ['Help', 'Water', 'Bill'].includes(p.reason) ? p.reason : 'Help', at: ctx.now }); return {}; }
      /* system */
      case 'event.status': { const e = r.events.find(x => x.id === p.id); if (e) { e.status = p.status; e.tries++; e.error = p.error; e.next = ctx.now + 6e4 * 2 ** e.tries; } return {}; }
      case 'order.online': { const o = find(p.o); if (Number(p.amount) < o.total) bad('Amount does not match.'); markPaid(r, ctx, o, 'Online', String(p.ref), 'Online'); return {}; }
      case 'optout': { const mob = phone(p.phone), k = r.customers.find(x => x.phone === mob); if (k) k.offers = false; return {}; }
      /* staff */
      case 'order.status': { const o = find(p.o), i = FLOW.indexOf(o.status), n = FLOW.indexOf(p.status); if (i < 0 || n < 0) bad('This order cannot change now.'); if (n !== i + 1 && n !== i - 1) bad('This order was already updated.'); o.status = p.status; o.times[p.status] = ctx.now; if (p.status === 'served' && o.type !== 'table' && o.pay.status === 'paid') o.closed = true; return {}; }
      case 'order.cancel': { const o = find(p.o); if (['served', 'cancelled'].includes(o.status)) bad('This order cannot be cancelled now.'); if (o.pay.status === 'paid') bad('This order is paid. Refund it first in your payment app.'); o.status = 'cancelled'; o.reason = text(p.reason, 120, 'the reason'); o.closed = true; const c = r.coupons.find(x => x.used === o.no); if (c) c.used = 0; return {}; }
      case 'order.pay': { const o = find(p.o); if (o.pay.status === 'paid') bad('Already paid.'); if (!['Cash', 'UPI', 'Card'].includes(p.mode)) bad('Choose how it was paid.'); markPaid(r, ctx, o, p.mode, p.mode === 'UPI' ? o.pay.utr || '' : '', a.name); return {}; }
      case 'call.done': { const c = r.calls.find(x => x.id === p.id); if (c) { c.done = ctx.now; c.by = a.name; } return {}; }
      case 'table.close': { const os = openOrders(r, String(p.table)); if (!os.length) bad('This table is already free.'); if (os.some(o => o.pay.status !== 'paid')) bad('Some of this bill is not paid yet.'); if (os.some(o => o.status !== 'served')) bad('Some dishes are not served yet.'); os.forEach(o => { o.closed = true; }); r.calls.forEach(c => { if (c.table === String(p.table) && !c.done) c.done = ctx.now; }); return {}; }
      case 'menu.available': { const m = r.menu.find(x => x.id === p.id) || bad('Dish not found.'); m.available = !m.available; return {}; }
      /* manager */
      case 'restaurant.open': r.open = !r.open; return {};
      case 'menu.save': {
        const options = String(p.options || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 12).map(l => { const m = /^(.{1,40}?)[\s:=,-]+₹?(\d{1,5})$/.exec(l); if (!m) bad(`Write toppings like "Extra cheese 40". Check: ${l.slice(0, 30)}`); return { name: m[1].trim(), price: +m[2] }; });
        const v = { name: text(p.name, 60, 'the dish name'), cat: text(p.cat, 30, 'the section'), price: num(p.price, 'the price', 1), desc: text(p.desc, 160, '', false), veg: p.veg === 'veg' || p.veg === true, art: ARTS.includes(p.art) ? p.art : 'bowl' };
        const m = r.menu.find(x => x.id === p.id), old = m?.options || []; v.options = options.map(o => ({ id: old.find(x => x.name === o.name)?.id || ctx.id(6), ...o })); v.photo = photo(p.photo, m?.photo, ctx); if (m) Object.assign(m, v); else r.menu.push({ id: ctx.id(8), available: true, ...v }); return {};
      }
      case 'menu.delete': r.menu = r.menu.filter(x => x.id !== p.id); return {};
      case 'tables.set': { const n = num(p.count, 'the number of tables', 1, 200); if (r.tables.slice(n).some(t => openOrders(r, t.id).length)) bad('A table you are removing has an open bill.'); r.tables = Array.from({ length: n }, (_, i) => r.tables[i] || { id: String(i + 1), code: ctx.id(12) }); return {}; }
      case 'table.newcode': { const t = r.tables.find(x => x.id === p.id) || bad('Table not found.'); t.code = ctx.id(12); return {}; }
      case 'settings.save': {
        if (p.upi && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(p.upi)) bad('Check the UPI ID, for example name@okaxis.'); if (p.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(p.gstin)) bad('Check the GST number.');
        Object.assign(r, { name: text(p.name, 60, 'the restaurant name'), tagline: text(p.tagline, 120, '', false), city: text(p.city, 40, '', false), address: text(p.address, 160, '', false), phone: phone(p.phone), hours: text(p.hours, 80, '', false), upi: p.upi || '', gstin: p.gstin || '', gstRate: num(p.gstRate, 'the GST rate', 0, 28), deliveryFee: num(p.deliveryFee, 'the delivery charge'), minDelivery: num(p.minDelivery, 'the smallest delivery order'), prep: num(p.prep, 'the cooking time', 1, 180), offerPct: num(p.offerPct, 'the offer', 0, 90), offerDays: num(p.offerDays, 'the offer days', 1, 365), delivery: !!p.delivery, takeaway: !!p.takeaway }); return {};
      }
      case 'staff.add': { const login = text(p.login, 30, 'the login name').toLowerCase(); if (!/^[a-z0-9._-]{3,}$/.test(login)) bad('Login name: 3 or more small letters or numbers.'); if (r.users.some(u => u.login === login)) bad('This login name is taken.'); if (!['manager', 'kitchen', 'waiter'].includes(p.role)) bad('Choose the job.'); r.users.push({ id: ctx.id(), login, name: text(p.name, 60, 'the name'), role: p.role, pass: ctx.hash(pass(p.password)), active: true }); return {}; }
      case 'staff.toggle': { const u = r.users.find(x => x.id === p.id) || bad('Not found.'); if (u.id === a.userId) bad('You cannot turn off your own login.'); u.active = !u.active; return {}; }
      case 'customer.offers': { const k = r.customers.find(x => x.phone === p.phone); if (k) k.offers = false; return {}; } // staff can only turn offers off
      case 'event.retry': { const e = r.events.find(x => x.id === p.id); if (e && e.status === 'failed') { e.status = 'pending'; e.tries = 0; ctx.emit({ kind: 'n8n', id: e.id }); } return {}; }
    }
  },
  tick(s, ctx) {
    const r = s.tenants[T]; for (const e of r.events) if (e.status === 'pending' && (e.next || 0) <= ctx.now && e.at < ctx.now - 3e4) ctx.emit({ kind: 'n8n', id: e.id });
    const k = dayKey(ctx.now); if (r.cleaned !== k) { // keep a year of orders; older days become totals
      r.cleaned = k; const old = ctx.now - 365 * DAY; for (const o of r.orders) if (o.at < old && o.pay.status === 'paid') { const d = dayKey(o.at); r.archived[d] = (r.archived[d] || 0) + o.total; }
      r.orders = r.orders.filter(o => o.at >= old); r.calls = r.calls.filter(c => c.at > ctx.now - 7 * DAY); ctx.touch(T);
    }
  },
  seed,
};
function makeOffer(r, ctx, k) {
  if (!r.offerPct) return ''; let c = r.coupons.find(x => x.phone === k.phone && !x.used && x.expires > ctx.now);
  if (!c) { const best = Object.entries(k.dishes).sort((a, b) => b[1] - a[1]).map(([id]) => r.menu.find(m => m.id === id)).find(Boolean); if (!best) return ''; c = { code: ctx.id(6).toUpperCase(), phone: k.phone, menuId: best.id, name: best.name, pct: r.offerPct, used: 0, expires: ctx.now + r.offerDays * DAY }; r.coupons.unshift(c); }
  return `${r.name}: your next ${c.name} is ${c.pct}% off. Code ${c.code}, valid for ${Math.ceil((c.expires - ctx.now) / DAY)} days. Reply STOP to opt out.`;
}

/* ---------- demo data: invented restaurant, people and numbers ---------- */
function seedMenu(ctx) {
  const M = (id, cat, name, price, art, veg, desc, ...opts) => ({ id, cat, name, price, art, veg, desc, photo: '', available: true, options: opts.map(([n, p], i) => ({ id: id + i, name: n, price: p })) });
  return [
    M('tikka', 'Starters', 'Paneer Tikka', 249, 'skewer', true, 'Paneer, peppers and onion from the tandoor, mint chutney', ['Extra paneer', 80], ['Extra chutney', 20]), M('kebab', 'Starters', 'Chicken Seekh Kebab', 289, 'skewer', false, 'Minced chicken, green chilli and coriander', ['Rumali roti', 30]), M('fries', 'Starters', 'Masala Fries', 129, 'fries', true, 'Tossed in chaat masala and lime', ['Cheese sauce', 40], ['Peri peri', 20]),
    M('pizza', 'Mains', 'Margherita Pizza', 299, 'pizza', true, 'Tomato, mozzarella and basil on a thin base', ['Extra cheese', 60], ['Olives', 40], ['Jalapeños', 30], ['Mushrooms', 50]), M('burger', 'Mains', 'Veg Burger', 149, 'burger', true, 'Potato and pea patty, onion, tomato, house sauce', ['Cheese slice', 30], ['Double patty', 60]), M('pasta', 'Mains', 'Pasta Arrabbiata', 269, 'pasta', true, 'Penne in a hot tomato and garlic sauce', ['Parmesan', 50], ['Grilled chicken', 90]), M('biryani', 'Mains', 'Chicken Dum Biryani', 319, 'bowl', false, 'Slow-cooked with saffron rice, served with raita', ['Boiled egg', 25], ['Extra raita', 30]), M('dal', 'Mains', 'Dal Makhani', 229, 'bowl', true, 'Black lentils cooked overnight with butter', ['Extra butter', 20]),
    M('naan', 'Breads', 'Garlic Naan', 69, 'bread', true, 'From the tandoor, brushed with garlic butter', ['Cheese filling', 40]),
    M('coffee', 'Drinks and sweets', 'Cold Coffee', 129, 'coffee', true, 'Blended with milk and ice cream', ['Extra shot', 40], ['Chocolate', 30]), M('lime', 'Drinks and sweets', 'Fresh Lime Soda', 89, 'coffee', true, 'Sweet, salted or both'), M('jamun', 'Drinks and sweets', 'Gulab Jamun', 99, 'sweet', true, 'Two pieces, served warm', ['Vanilla ice cream', 50]),
  ];
}
function seed(ctx) {
  const now = ctx.now, r = blank({ name: 'Mitti & Mint', tagline: 'Tandoor, pizza and cold coffee, brought to your table.', city: 'Pune', address: '8 Garden Lane', phone: '9000000010', upi: 'mittimint@demo', menu: seedMenu(ctx) });
  r.users = [['manager', 'Rhea Kapoor', 'manager'], ['kitchen', 'Kitchen', 'kitchen'], ['waiter', 'Sameer', 'waiter']].map(([login, name, role], i) => ({ id: 'u' + i, login, name, role, pass: ctx.hash(login + '-demo'), active: true }));
  r.tables = Array.from({ length: 12 }, (_, i) => ({ id: String(i + 1), code: 'demotable' + String(i + 1).padStart(2, '0') }));
  let q = 11; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, line = (id, qty, ...o) => { const m = r.menu.find(x => x.id === id), os = o.map(i => m.options[i]); return { id, name: m.name, qty, opts: os.map(x => x.name), base: m.price, price: m.price + os.reduce((a, x) => a + x.price, 0) }; };
  const mk = (at, table, items, status, paid, o = {}) => { const t = items.reduce((a, i) => a + i.price * i.qty, 0), fee = o.type === 'delivery' ? r.deliveryFee : 0; r.orders.unshift({ no: r.nextNo++, token: ctx.id(20), type: 'table', table, items, subtotal: t, discount: 0, fee, total: t + fee, status, pay: paid ? { status: 'paid', mode: paid, ref: '', at: at + 18e5 } : { status: 'pending' }, customer: { name: '', phone: '', address: '' }, note: '', offers: false, at, times: { new: at }, eta: 20, closed: false, ...o }); };
  r.nextNo = 1; for (let d = 6; d >= 0; d--) for (let i = 0; i < 9 + Math.floor(rnd() * 5); i++) { const ds = Date.parse(dayKey(now) + 'T00:00:00Z') - IST - d * DAY, at = ds + (12 + Math.floor(rnd() * 10)) * 36e5 + rnd() * 36e5; if (at > now - 36e5) continue; const p = () => r.menu[Math.floor(rnd() * r.menu.length)].id; mk(at, String(1 + Math.floor(rnd() * 12)), [line(p(), 1 + Math.floor(rnd() * 2)), line(p(), 1)], 'served', ['UPI', 'Cash', 'Online', 'Card'][Math.floor(rnd() * 4)], { closed: true }); }
  r.nextNo = Math.max(101, r.nextNo); const min = m => now - m * 6e4;
  mk(min(52), '4', [line('biryani', 2), line('naan', 4), line('coffee', 2)], 'served', 'UPI'); mk(min(34), '9', [line('pizza', 2, 0), line('fries', 2)], 'served', 'Online'); mk(min(24), '5', [line('dal', 1), line('naan', 3), line('tikka', 1)], 'ready');
  mk(min(13), '2', [line('burger', 2), line('pasta', 1), line('lime', 2)], 'preparing', null, { note: 'Less spicy please' }); mk(min(8), undefined, [line('kebab', 1), line('biryani', 1)], 'accepted', 'Online', { type: 'delivery', customer: { name: 'Naina Bose', phone: '9000030001', address: 'Flat 4, 22 Hill View' } }); mk(min(3), '11', [line('pasta', 1), line('coffee', 1)], 'new');
  r.customers = [{ phone: '9000030001', name: 'Naina Bose', offers: true, consentAt: min(8), count: 3, spent: 1874, dishes: { biryani: 3, kebab: 1 }, last: min(8) }, { phone: '9000030002', name: 'Arnav Shah', offers: false, count: 1, spent: 428, dishes: { pizza: 1 }, last: min(3000) }];
  ctx.touch(T); return { tenants: { [T]: r } };
}
