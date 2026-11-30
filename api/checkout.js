// Cria a sessão de pagamento da Stripe (assinatura mensal) e devolve o link.
// POST /api/checkout  { email? }  (com ou sem sessão)  -> { url }
// GET  /api/checkout?email=...  -> redireciona direto para a Stripe (útil em botões da página de vendas)
// Variáveis: STRIPE_SECRET_KEY, STRIPE_PRICE_ID, SITE_URL
import { env, stripe, userFromRequest, json } from './_lib.js';

const LOCALES = { en: 'en', es: 'es', pt: 'pt', fr: 'fr', de: 'de' };
async function criarSessao(email, lang, origem) {
  const site = env('SITE_URL', 'https://oasismind.vercel.app');
  const p = {
    mode: 'subscription',
    'line_items[0][price]': env('STRIPE_PRICE_ID'),
    'line_items[0][quantity]': '1',
    allow_promotion_codes: 'true',
    success_url: `${site}/?pago=1#hoje`,
    cancel_url: origem === 'vendas' ? `${site}/vendas/` : `${site}/#hoje`,
    'subscription_data[metadata][app]': 'oasis',
    locale: LOCALES[lang] || 'auto'
  };
  if (email) p.customer_email = email;
  const s = await stripe('checkout/sessions', p);
  return s.url;
}

export async function POST(req) {
  try {
    const user = await userFromRequest(req).catch(() => null);
    const body = await req.json().catch(() => ({}));
    const email = (user?.email || body.email || '').trim().toLowerCase();
    return json({ url: await criarSessao(/^\S+@\S+\.\S+$/.test(email) ? email : '') });
  } catch (e) {
    console.error('checkout', e.message);
    return json({ error: 'checkout_failed' }, 500);
  }
}

export async function GET(req) {
  try {
    const q = new URL(req.url).searchParams;
    const email = (q.get('email') || '').trim().toLowerCase();
    const url = await criarSessao(/^\S+@\S+\.\S+$/.test(email) ? email : '', q.get('lang'), q.get('from'));
    return Response.redirect(url, 303);
  } catch (e) {
    console.error('checkout', e.message);
    return new Response('Checkout indisponível', { status: 500 });
  }
}
