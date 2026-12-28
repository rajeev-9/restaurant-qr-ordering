import { core, FLOW } from './core.js'; import { $, $$, connect, dialog, field, formData, ftime, html, qr, render, rs, toast, upiLink } from './lib.js'; import { dish } from './art.js';
const q = new URLSearchParams(location.search), t = q.get('t') || '', app = $('#app'), api = await connect(core);
let type = t ? 'table' : q.get('type') === 'delivery' ? 'delivery' : 'takeaway';
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const OK = 'plateqr:orders:' + (t || 'home'), CK = 'plateqr:cart:' + (t || 'home');
let mine = store.get(OK, []), cart = store.get(CK, []), screen = q.get('o') ? 'track' : 'menu', cur = q.get('o'), vegOnly = false, v, key = crypto.randomUUID?.() || String(Math.random()).slice(2);
if (cur && !mine.includes(cur)) { mine.unshift(cur); store.set(OK, mine); }
const find = id => v.menu.find(m => m.id === id), unit = l => { const m = find(l.id); return m ? m.price + l.opts.reduce((a, o) => a + (m.options.find(x => x.id === o)?.price || 0), 0) : 0; };
const count = () => cart.reduce((a, l) => a + l.qty, 0), sum = () => cart.reduce((a, l) => a + unit(l) * l.qty, 0), save = () => store.set(CK, cart);
const payload = (f = {}) => ({ type, t, items: cart, ...f });
async function load() {
  try { v = await api.view({ page: 'public', ...(t && { t }), ...(mine.length && { o: mine.slice(0, 10).join(',') }) }); cart = cart.filter(l => find(l.id)); document.title = v.name; if (screen !== 'cart') draw(); }
  catch (e) { render(app, html`<main class="login"><h1>${e.message}</h1><a class="btn pri" href="index.html">Go to the website</a></main>`); }
}
const header = () => html`<header class="chead"><div>${screen !== 'menu' ? html`<button class="btn sm" data-a="menu" aria-label="Back to menu">‹ Menu</button>` : ''}<h1>${v.name}</h1>${t ? html`<span class="tag wait">Table ${v.table}</span><button class="btn sm" data-a="waiter">Call waiter</button>` : html`<span class="tag wait">${type === 'delivery' ? 'Delivery' : 'Takeaway'}</span>`}</div></header>`;
const TXT = { new: 'Sent to the kitchen', accepted: 'Accepted', preparing: 'Preparing', ready: type === 'delivery' ? 'On the way soon' : 'Ready', served: type === 'delivery' ? 'Delivered' : type === 'takeaway' ? 'Collected' : 'Served' };
function draw() {
  if (screen === 'track') return track(); if (screen === 'cart') return cartScreen();
  const M = v.menu.filter(m => !vegOnly || m.veg), cats = [...new Set(M.map(m => m.cat))], live = (v.orders || []).filter(o => !['served', 'cancelled'].includes(o.status));
  render(app, html`${header()}<main>${t && v.waiting && html`<p class="strip" role="status">A waiter is coming to your table</p>`}${(live.length ? live : t ? v.orders || [] : []).slice(0, 3).map(o => html`<button class="strip" data-a="track" data-id="${o.token}"><span>Order #${o.no}</span><span>${TXT[o.status] || 'Cancelled'} ›</span></button>`)}
  ${!t && html`<div class="cats">${v.takeaway && html`<button class="${type === 'takeaway' && 'on'}" data-a="type" data-id="takeaway">Takeaway</button>`}${v.delivery && html`<button class="${type === 'delivery' && 'on'}" data-a="type" data-id="delivery">Delivery</button>`}</div>`}
  ${!v.open && html`<p class="strip">The kitchen is closed now. You can look at the menu.</p>`}<nav class="cats" aria-label="Menu sections"><button class="${vegOnly && 'on'}" data-a="veg" aria-pressed="${String(vegOnly)}">Veg only</button>${cats.map((c, i) => html`<a href="#c${i}">${c}</a>`)}</nav>
  ${cats.map((c, i) => html`<h2 class="cat" id="c${i}">${c}</h2>${M.filter(m => m.cat === c).map(m => { const n = cart.filter(l => l.id === m.id).reduce((a, l) => a + l.qty, 0); return html`<div class="item ${!m.available && 'off'}">${dish(m)}<div class="g"><b><i class="veg ${!m.veg && 'non'}" role="img" aria-label="${m.veg ? 'Veg' : 'Non-veg'}"></i>${m.name}</b><p>${m.desc}</p><span class="price">${rs(m.price)}</span>${m.options.length > 0 && html` <small>toppings</small>`}</div>${!m.available ? html`<small>Sold out</small>` : n && !m.options.length ? html`<div class="qty"><button data-a="dec" data-id="${m.id}" aria-label="One less ${m.name}">−</button><span>${n}</span><button data-a="add" data-id="${m.id}" aria-label="One more ${m.name}">+</button></div>` : html`<button class="add" data-a="add" data-id="${m.id}" aria-label="Add ${m.name}">${n ? html`<span class="tag new">${n}</span>` : '+'}</button>`}</div>`; })}`)}
  ${v.gst && html`<p class="mut" style="margin-top:16px">Prices include GST.</p>`}</main>${count() > 0 && html`<div class="bar"><button class="btn pri full" data-a="cart"><span>View order, ${count()} item${count() > 1 ? 's' : ''}</span><span>${rs(sum())}</span></button></div>`}`);
}
function lines() {
  render($('#lines'), html`${cart.map((l, i) => { const m = find(l.id); return html`<div class="item"><div class="g"><b>${m.name}</b>${l.opts.length > 0 && html`<p>${l.opts.map(o => m.options.find(x => x.id === o)?.name).join(', ')}</p>`}<span class="price">${rs(unit(l) * l.qty)}</span></div><div class="qty"><button type="button" data-a="less" data-id="${i}" aria-label="One less">−</button><span>${l.qty}</span><button type="button" data-a="more" data-id="${i}" aria-label="One more">+</button></div></div>`; })}`); totals();
}
async function totals() {
  const f = $('#cf'), code = f.code?.value.trim(), base = { subtotal: sum(), discount: 0, fee: type === 'delivery' ? v.deliveryFee : 0 }; let p = { ...base, total: base.subtotal + base.fee }, er = '';
  if (code) try { p = await api.act('price', payload({ code, phone: f.phone.value })); } catch (e) { er = e.message; }
  render($('#tot'), html`<div class="tot"><span>Dishes</span><span>${rs(p.subtotal)}</span></div>${p.discount > 0 && html`<div class="tot green"><span>Offer</span><span>−${rs(p.discount)}</span></div>`}${p.fee > 0 && html`<div class="tot"><span>Delivery</span><span>${rs(p.fee)}</span></div>`}<div class="tot big"><span>Total</span><span>${rs(p.total)}</span></div>${v.gst && html`<small>GST included</small>`}${er && html`<p class="red">${er}</p>`}`); $('#place span:last-child').textContent = rs(p.total);
}
function cartScreen() {
  const me = store.get('plateqr:me', {});
  render(app, html`${header()}<main><h2 class="cat">Your order</h2><form id="cf" novalidate><div id="lines"></div><br><label class="f"><span>Note for the kitchen (optional)</span><input name="note" maxlength="200" placeholder="Less spicy, no onion"></label>
  <div class="card">${type !== 'table' ? field('Name', 'name', 'required maxlength="60" autocomplete="name"') : ''}${field(type === 'table' ? 'Mobile number (optional)' : 'Mobile number', 'phone', `inputmode="numeric" maxlength="14" autocomplete="tel-national" ${type !== 'table' ? 'required' : ''}`)}${type === 'delivery' ? html`<label class="f"><span>Delivery address</span><textarea name="address" rows="3" required maxlength="250" autocomplete="street-address"></textarea></label>` : ''}
  <label class="chk"><input type="checkbox" name="offers"><span>Send me offers on WhatsApp<br><small>Only if you tick this. Reply STOP any time.</small></span></label><details><summary>I have an offer code</summary><br>${field('Offer code', 'code', 'maxlength="10" autocapitalize="characters"')}</details></div><div class="card" id="tot"></div><p class="err" role="alert"></p>
  <div class="bar"><button class="btn pri full" id="place"><span>Place order</span><span></span></button></div></form></main>`); app.__h = null;
  const f = $('#cf'); if (f.name instanceof Element || $('[name=name]', f)) $('[name=name]', f).value = me.name || ''; $('[name=phone]', f).value = me.phone || ''; if ($('[name=address]', f)) $('[name=address]', f).value = me.address || '';
  $('[name=code]', f).onchange = totals; $('[name=phone]', f).onchange = () => f.code.value && totals();
  f.onsubmit = async e => {
    e.preventDefault(); if (!f.checkValidity()) return f.reportValidity(); const d = formData(f), er = $('.err', f), b = $('#place'); er.textContent = '';
    if (d.offers && !d.phone) { er.textContent = 'Enter your mobile number to get offers.'; $('[name=phone]', f).focus(); return; } b.disabled = true;
    try { const o = await api.act('order.place', payload({ ...d, key })); store.set('plateqr:me', { name: d.name || me.name, phone: d.phone, address: d.address || me.address }); mine.unshift(o.token); store.set(OK, mine.slice(0, 20)); cart = []; save(); key = String(Math.random()).slice(2) + Date.now(); cur = o.token; screen = 'track'; await load(); scrollTo(0, 0); } catch (x) { er.textContent = x.message; b.disabled = false; if (/sold out|menu/.test(x.message)) load(); }
  };
  lines();
}
function track() {
  const o = v.orders?.find(x => x.token === cur); if (!o) { screen = 'menu'; return draw(); }
  const at = FLOW.indexOf(o.status), upi = v.upi && upiLink(v.upi, v.name, o.total, 'Order ' + o.no);
  render(app, html`${header()}<main><div class="done"><p>${o.status === 'cancelled' ? 'Order cancelled' : at === 0 ? 'Order placed. Your order number' : 'Your order number'}</p><div class="num">#${o.no}</div><p class="mut">${o.table ? `Table ${o.table}, ` : ''}${ftime(o.at)}${at < 3 && at >= 0 ? `, usually ready in about ${o.eta} minutes` : ''}</p></div>
  ${o.status === 'cancelled' ? html`<div class="card"><p>${o.reason}</p><p class="mut">Please ask the staff if you have a question.</p></div>` : html`<ol class="steps" aria-live="polite">${FLOW.slice(1).map((s, i) => html`<li class="${i + 1 < at || (i + 1 === at && at === 4) ? 'was' : i + 1 === at ? 'now' : ''}"><b>${TXT[s]}</b>${o.times[s] && at > i && html`<span>${ftime(o.times[s])}</span>`}</li>`)}</ol>`}<br>
  <div class="card"><h2>Bill</h2>${o.items.map(i => html`<div class="tot"><span>${i.qty} × ${i.name}${i.opts.length > 0 && html`<br><small>${i.opts.join(', ')}</small>`}</span><span>${rs(i.price * i.qty)}</span></div>`)}${o.discount > 0 && html`<div class="tot green"><span>Offer</span><span>−${rs(o.discount)}</span></div>`}${o.fee > 0 && html`<div class="tot"><span>Delivery</span><span>${rs(o.fee)}</span></div>`}<div class="tot big"><span>Total</span><span>${rs(o.total)}</span></div></div>
  ${o.pay.status === 'paid' ? html`<div class="card"><h2 class="green">Paid. Thank you!</h2></div>` : o.status !== 'cancelled' && html`<div class="card"><h2>Pay</h2>${o.pay.status === 'submitted' ? html`<p>UTR ${o.pay.utr} was sent. The staff will check and confirm.</p>` : html`<p class="mut">Pay now, or pay ${o.type === 'delivery' ? 'on delivery' : 'the staff'} by cash, card or UPI.</p><br>${(api.demo || api.features.online) && html`<button class="btn pri full" data-a="pay">${api.demo ? 'Pay online (demo, no real money)' : 'Pay online'}</button><br><br>`}${upi && html`<details><summary>Pay by UPI</summary><br><a class="btn full" href="${upi}">Open UPI app</a><br><br>${qr(upi, 'UPI payment QR code')}${api.demo && html`<small>Demo UPI ID. Do not pay.</small>`}<br><form id="uf">${field('After paying, enter the UTR number', 'utr', 'required inputmode="numeric" maxlength="16"')}<button class="btn">Send UTR</button><p class="err" role="alert"></p></form></details>`}`}</div>`}
  ${o.offers && html`<p class="mut">You get offers on WhatsApp. <button class="btn sm" data-a="nooffers">Stop offers</button></p><br>`}<button class="btn full" data-a="menu">Order more</button></main>`);
  const f = $('#uf'); if (f) f.onsubmit = async e => { e.preventDefault(); try { await api.act('order.utr', { o: cur, ...formData(f) }); await load(); } catch (x) { $('.err', f).textContent = x.message; } };
}
function put(id, opts, qty) { const l = cart.find(x => x.id === id && x.opts.join() === opts.join()); if (l) l.qty = Math.min(30, l.qty + qty); else cart.push({ id, opts, qty }); save(); draw(); }
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const { a, id } = b.dataset;
  switch (a) {
    case 'add': { const m = find(id); if (!m.options.length) return put(id, [], 1);
      const d = dialog(m.name, html`<div class="item">${dish(m)}<p>${m.desc}</p></div><br><b>Add toppings</b>${m.options.map(o => html`<label class="chk"><input type="checkbox" value="${o.id}"><span>${o.name} <span class="price">+${rs(o.price)}</span></span></label>`)}<div class="row sp"><div class="qty"><button type="button" class="m" aria-label="One less">−</button><span>1</span><button type="button" class="p" aria-label="One more">+</button></div><button class="btn pri" type="submit">Add <span class="sum">${rs(m.price)}</span></button></div>`, () => { put(id, on(), n); });
      let n = 1; const on = () => $$('input:checked', d).map(x => x.value), up = () => { $('.qty span', d).textContent = n; $('.sum', d).textContent = rs(n * unit({ id, opts: on() })); }; $('.m', d).onclick = () => { n = Math.max(1, n - 1); up(); }; $('.p', d).onclick = () => { n = Math.min(30, n + 1); up(); }; d.addEventListener('change', up); break; }
    case 'dec': { const l = cart.find(x => x.id === id); if (--l.qty < 1) cart = cart.filter(x => x !== l); save(); draw(); break; }
    case 'less': case 'more': cart[id].qty += a === 'more' ? 1 : -1; cart = cart.filter(l => l.qty > 0); save(); if (cart.length) lines(); else { screen = 'menu'; draw(); } break;
    case 'cart': screen = 'cart'; draw(); scrollTo(0, 0); break; case 'menu': screen = 'menu'; draw(); scrollTo(0, 0); break;
    case 'track': cur = id; screen = 'track'; draw(); scrollTo(0, 0); break; case 'veg': vegOnly = !vegOnly; draw(); break;
    case 'type': type = id; draw(); break;
    case 'waiter': { const d = dialog('Call the waiter', html`<p>What do you need?</p><br><div class="row">${['Help', 'Water', 'Bill'].map(x => html`<button type="button" class="btn pri" data-r="${x}">${x}</button>`)}</div><br>`); d.onclick = async x => { const r = x.target.dataset.r; if (!r) return; d.close(); try { await api.act('waiter.call', { t, reason: r }); toast('The staff know. A waiter is coming.'); load(); } catch (y) { toast(y.message, true); } }; break; }
    case 'pay': b.disabled = true; try { if (api.demo) { await api.act('order.demoPay', { o: cur }); await load(); } else location.href = (await api.call('pay-online', { o: cur })).url; } catch (x) { toast(x.message, true); b.disabled = false; } break;
    case 'nooffers': await api.act('order.offers', { o: cur }); toast('Offers are off'); load(); break;
  }
});
api.watch(() => { if (!$('#uf input')?.value) load(); }); await load();
if (v) { if (t === '' && !v[type]) type = v.takeaway ? 'takeaway' : 'delivery'; }
