// Webhook da Stripe: libera ou revoga o acesso conforme a assinatura.
// URL para cadastrar na Stripe: https://oasismind.vercel.app/api/stripe-webhook
// Eventos: checkout.session.completed, customer.subscription.created, customer.subscription.updated,
//          customer.subscription.deleted, invoice.paid
// Meta (opcional): META_CAPI_TOKEN, META_PIXEL_ID, META_TEST_EVENT_CODE — envia a compra (Purchase) só se houve consentimento na página de vendas
// Variáveis: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL
import crypto from 'node:crypto';
import { env, db, stripe, json } from './_lib.js';

// Confere a assinatura do evento (cabeçalho Stripe-Signature) sem depender do SDK
function assinaturaValida(raw, header, segredo) {
  if (!header || !segredo) return false;
  const partes = header.split(',').map(x => x.split('='));
  const ts = partes.find(([k]) => k === 't')?.[1];
  const v1s = partes.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!ts || !v1s.length || Math.abs(Date.now() / 1000 - Number(ts)) > 600) return false;
  const esperado = crypto.createHmac('sha256', segredo).update(`${ts}.${raw}`).digest('hex');
  return v1s.some(v => v.length === esperado.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(esperado)));
}

const ATIVOS = ['active', 'trialing', 'past_due'];

async function emailDoCliente(customerId) {
  const [p] = await db(`purchases?select=email&stripe_customer_id=eq.${encodeURIComponent(customerId)}`);
  if (p) return p.email;
  const c = await stripe(`customers/${customerId}`);
  return (c.email || '').toLowerCase() || null;
}

async function gravar(email, dados) {
  // Acessos de administrador nunca são alterados pela Stripe
  const adm = await db(`purchases?select=email&provider=eq.admin&email=eq.${encodeURIComponent(email)}`);
  if (adm.length) return 'admin';
  await db('purchases?on_conflict=email,product', {
    method: 'POST', prefer: 'resolution=merge-duplicates',
    body: [{ email, product: 'oasis', plan: 'monthly', provider: 'stripe', updated_at: new Date().toISOString(), ...dados }]
  });
  return 'ok';
}

async function enviarCodigo(email) {
  const site = env('SITE_URL', 'https://oasismind.vercel.app');
  const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/otp?redirect_to=${encodeURIComponent(site + '/')}`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, create_user: true })
  });
  if (!r.ok) console.error('codigo de acesso', r.status, await r.text());
}

// Conversions API da Meta: evento Purchase do lado do servidor (email só em hash SHA-256)
async function metaCompra(o, email) {
  const m = o.metadata || {};
  const token = env('META_CAPI_TOKEN');
  if (!token || m.ad_consent !== '1') return;
  const h = v => crypto.createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex');
  const user_data = {};
  if (email) user_data.em = [h(email)];
  if (m.fbp) user_data.fbp = m.fbp;
  if (m.fbc) user_data.fbc = m.fbc;
  if (m.ip) user_data.client_ip_address = m.ip;
  if (m.ua) user_data.client_user_agent = m.ua;
  const pais = o.customer_details?.address?.country;
  if (pais) user_data.country = [h(pais)];
  const corpo = {
    data: [{
      event_name: 'Purchase',
      event_time: Math.floor(Date.now() / 1000),
      event_id: o.id,
      action_source: 'website',
      event_source_url: 'https://oasismind.eu/',
      user_data,
      custom_data: { currency: (o.currency || 'eur').toUpperCase(), value: (o.amount_total ?? 990) / 100, content_name: 'Oasis Mind', content_type: 'product' }
    }],
    access_token: token
  };
  if (env('META_TEST_EVENT_CODE')) corpo.test_event_code = env('META_TEST_EVENT_CODE');
  try {
    const r = await fetch(`https://graph.facebook.com/v22.0/${env('META_PIXEL_ID', '1943132860146771')}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    if (!r.ok) console.error('meta capi', r.status, await r.text()); else console.log('meta capi ok', o.id);
  } catch (e) { console.error('meta capi', e.message); }
}

export function GET() { return new Response('ok'); }

export async function POST(req) {
  const raw = await req.text();
  if (!assinaturaValida(raw, req.headers.get('stripe-signature'), env('STRIPE_WEBHOOK_SECRET'))) return new Response('assinatura inválida', { status: 400 });
  const ev = JSON.parse(raw);
  const o = ev.data?.object || {};
  try {
    if (ev.type === 'checkout.session.completed' && o.mode === 'subscription') {
      const email = (o.customer_details?.email || o.customer_email || '').toLowerCase();
      if (email) {
        const r = await gravar(email, { status: 'active', stripe_customer_id: o.customer, stripe_subscription_id: o.subscription, order_id: o.id });
        if (r === 'ok') await enviarCodigo(email);
      }
      await metaCompra(o, email);
    } else if (ev.type.startsWith('customer.subscription.')) {
      const email = await emailDoCliente(o.customer);
      const fim = o.items?.data?.[0]?.current_period_end || o.current_period_end;
      const status = ev.type === 'customer.subscription.deleted' ? 'revoked' : ATIVOS.includes(o.status) ? 'active' : 'revoked';
      if (email) await gravar(email, { status, stripe_customer_id: o.customer, stripe_subscription_id: o.id, current_period_end: fim ? new Date(fim * 1000).toISOString() : null });
    } else if (ev.type === 'invoice.paid' && o.customer) {
      const email = (o.customer_email || '').toLowerCase() || await emailDoCliente(o.customer);
      if (email) await gravar(email, { status: 'active', stripe_customer_id: o.customer });
    }
    console.log('stripe', ev.type, o.id);
    return json({ ok: true });
  } catch (e) {
    console.error('stripe webhook', ev.type, e.message);
    return json({ error: 'failed' }, 500);
  }
}
