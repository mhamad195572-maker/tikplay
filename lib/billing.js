// الاشتراكات: Stripe Checkout + Customer Portal + Webhook (بدون SDK) ووضع محاكاة للتطوير
import crypto from 'node:crypto';
import { jsonStore, setSub, userById, userByCustomer, entitlement } from './users.js';

const env = process.env;
const KEY = env.STRIPE_SECRET_KEY || '';
const WH_SECRET = env.STRIPE_WEBHOOK_SECRET || '';
const PUBLIC_URL = (env.PUBLIC_URL || '').replace(/\/$/, '');
const DEV = env.DEV_BILLING === '1' && !/^https:/i.test(PUBLIC_URL);   // محاكاة الدفع ممنوعة على https
const DAY = 86400000;

export const CURRENCY = (env.CURRENCY || 'USD').toUpperCase();
// الأسعار أدناه مجرد قيم افتراضية؛ اضبطها من .env وأنشئ الأسعار نفسها في لوحة Stripe.
export const PLANS = {
  monthly: { id: 'monthly', amount: Number(env.PRICE_MONTHLY || 9.99), interval: 'month', stripePrice: env.STRIPE_PRICE_MONTHLY || '' },
  yearly: { id: 'yearly', amount: Number(env.PRICE_YEARLY || 89), interval: 'year', stripePrice: env.STRIPE_PRICE_YEARLY || '' }
};
export const billingMode = () => KEY ? 'stripe' : DEV ? 'demo' : 'off';
const baseUrl = req => PUBLIC_URL || `http://${req.headers.host || 'localhost:3000'}`;

const B = jsonStore('billing.json', () => ({ events: [] }));

function enc(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v && typeof v === 'object') enc(v, key, out); else if (v !== undefined && v !== '') out.push([key, String(v)]);
  }
  return out;
}
async function stripe(path, params) {
  const r = await fetch('https://api.stripe.com/v1' + path, {
    method: 'POST', headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(enc(params)), signal: AbortSignal.timeout(15000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || 'Stripe error ' + r.status);
  return j;
}

export async function checkout(user, planId, req) {
  const plan = PLANS[planId]; if (!plan) throw new Error('خطة غير معروفة');
  const mode = billingMode();
  if (mode === 'off') { const e = new Error('الدفع غير مُفعَّل على هذا الخادم بعد'); e.status = 503; throw e; }
  if (entitlement(user).reason === 'paid') throw new Error('لديك اشتراك فعّال بالفعل، استخدم إدارة الفوترة');
  if (mode === 'demo') {   // محاكاة للتجربة فقط: لا مال حقيقي
    setSub(user, { status: 'active', plan: plan.id, periodEnd: Date.now() + (plan.interval === 'year' ? 365 : 30) * DAY, simulated: true, cancelAtPeriodEnd: false });
    return { url: '/account?checkout=success' };
  }
  if (!plan.stripePrice) { const e = new Error('لم يُضبط معرّف سعر Stripe لهذه الخطة'); e.status = 503; throw e; }
  const s = await stripe('/checkout/sessions', {
    mode: 'subscription', 'line_items': { 0: { price: plan.stripePrice, quantity: 1 } },
    success_url: baseUrl(req) + '/account?checkout=success', cancel_url: baseUrl(req) + '/#pricing',
    client_reference_id: user.id, customer: user.sub?.customerId, customer_email: user.sub?.customerId ? '' : user.email,
    allow_promotion_codes: 'true', subscription_data: { metadata: { uid: user.id } }, metadata: { uid: user.id }
  });
  return { url: s.url };
}
export async function portal(user, req) {
  if (billingMode() === 'demo' && user.sub?.simulated) { setSub(user, { status: 'canceled', cancelAtPeriodEnd: false }); return { url: '/account?checkout=canceled' }; }
  if (!user.sub?.customerId) throw new Error('لا يوجد اشتراك مرتبط بحسابك');
  const s = await stripe('/billing_portal/sessions', { customer: user.sub.customerId, return_url: baseUrl(req) + '/account' });
  return { url: s.url };
}

/* ---------- Webhook ---------- */
function verify(raw, header) {
  if (!WH_SECRET) return false;
  const parts = String(header || '').split(',').map(s => s.split('='));
  const t = parts.find(p => p[0] === 't')?.[1], sigs = parts.filter(p => p[0] === 'v1').map(p => p[1]);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const exp = crypto.createHmac('sha256', WH_SECRET).update(`${t}.${raw}`).digest();
  return sigs.some(s => { const b = Buffer.from(s, 'hex'); return b.length === exp.length && crypto.timingSafeEqual(b, exp); });
}
const planFromPrice = id => Object.values(PLANS).find(p => p.stripePrice && p.stripePrice === id)?.id || 'monthly';
function applySubscription(sub, fallbackUser) {
  const user = userById(sub.metadata?.uid) || userByCustomer(sub.customer) || fallbackUser; if (!user) return;
  const item = sub.items?.data?.[0];
  const end = sub.current_period_end ?? item?.current_period_end;   // الإصدارات الحديثة تنقله إلى عنصر الاشتراك
  setSub(user, {
    customerId: sub.customer, subscriptionId: sub.id, status: sub.status, plan: planFromPrice(item?.price?.id),
    periodEnd: end ? end * 1000 : user.sub?.periodEnd || 0, cancelAtPeriodEnd: !!sub.cancel_at_period_end, simulated: false
  });
}
export function handleWebhook(raw, sigHeader) {
  if (!verify(raw, sigHeader)) { const e = new Error('invalid signature'); e.status = 400; throw e; }
  const ev = JSON.parse(raw);
  if (B.data.events.includes(ev.id)) return { duplicate: true };
  const o = ev.data?.object || {};
  switch (ev.type) {
    case 'checkout.session.completed': {
      const u = userById(o.client_reference_id || o.metadata?.uid);
      if (u && o.mode === 'subscription') setSub(u, { customerId: o.customer, subscriptionId: o.subscription, status: 'active', periodEnd: u.sub?.periodEnd || Date.now() + 32 * DAY, simulated: false });
      break;
    }
    case 'customer.subscription.created': case 'customer.subscription.updated': case 'customer.subscription.deleted':
      applySubscription(o); break;
    case 'invoice.payment_failed': { const u = userByCustomer(o.customer); if (u && u.sub) setSub(u, { status: 'past_due' }); break; }
  }
  B.data.events.push(ev.id); if (B.data.events.length > 300) B.data.events.splice(0, 100); B.save();
  return { ok: true };
}
