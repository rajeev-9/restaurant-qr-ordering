// n8n (Google Sheets + WhatsApp offers) and Razorpay. Both stay off until their keys are in .env.
import crypto from 'node:crypto';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const oops = m => { throw Object.assign(new Error(m), { user: true, status: 400 }); };
export function integrations({ env, state, system, baseUrl }) {
  const RZ = env.RAZORPAY_API_URL || 'https://api.razorpay.com', online = !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET), r = () => state.tenants.main;
  const post = async (url, headers, body) => { const x = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); if (!x.ok) throw new Error('HTTP ' + x.status); return x.json().catch(() => ({})); };
  return {
    features: { online, n8n: !!env.N8N_WEBHOOK_URL },
    async job({ id }) {
      const e = r().events.find(x => x.id === id); if (!e || !['pending'].includes(e.status)) return;
      if (!env.N8N_WEBHOOK_URL) return system('event.status', { id, status: 'off' });
      try { await post(env.N8N_WEBHOOK_URL, { 'x-plateqr-secret': env.N8N_SECRET || '' }, { id: e.id, event: e.type, ...e.data }); system('event.status', { id, status: 'sent' }); } catch (x) { system('event.status', { id, status: e.tries >= 5 ? 'failed' : 'pending', error: x.message.slice(0, 120) }); }
    },
    async payOnline({ o: token }, req) {
      const o = r().orders.find(x => x.token === token); if (!o) oops('Order not found.'); if (!online) oops('Online payment is not set up.'); if (o.pay.status === 'paid' || o.status === 'cancelled') oops('This order cannot be paid now.');
      try { const j = await post(RZ + '/v1/payment_links', { authorization: 'Basic ' + Buffer.from(env.RAZORPAY_KEY_ID + ':' + env.RAZORPAY_KEY_SECRET).toString('base64') }, { amount: o.total * 100, currency: 'INR', description: `${r().name} order ${o.no}`, notes: { order: token }, callback_url: baseUrl(req) + 'order.html?o=' + token, callback_method: 'get' }); return { url: j.short_url }; } catch (e) { console.error('razorpay:', e.message); oops('Online payment is not working now. Please pay at the counter.'); }
    },
    async hook(p, req, url, body, reply) {
      if (p === 'razorpay' && body) {
        if (!env.RAZORPAY_WEBHOOK_SECRET || !same(req.headers['x-razorpay-signature'] || '', crypto.createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex'))) return reply(401, { error: 'Bad signature' });
        const j = JSON.parse(body); if (j.event === 'payment_link.paid') { const pay = j.payload.payment.entity; system('order.online', { o: j.payload.payment_link.entity.notes.order, amount: pay.amount / 100, ref: pay.id }); } return reply(200, {});
      }
      if (p === 'optout' && body) { if (!env.N8N_SECRET || !same(req.headers['x-plateqr-secret'] || '', env.N8N_SECRET)) return reply(401, { error: 'Wrong secret' }); system('optout', { phone: JSON.parse(body).phone }); return reply(200, { ok: true }); }
      return reply(404, { error: 'Not found' });
    },
  };
}
