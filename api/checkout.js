// Cria a sessão de pagamento da Stripe (assinatura mensal) e devolve o link.
// POST /api/checkout  { email? }  (com ou sem sessão)  -> { url }
// GET  /api/checkout?email=...  -> redireciona direto para a Stripe (útil em botões da página de vendas)
// Variáveis: STRIPE_SECRET_KEY, STRIPE_PRICE_ID, SITE_URL
import { env, stripe, userFromRequest, json } from './_lib.js';

const LOCALES = { en: 'en', es: 'es', pt: 'pt', fr: 'fr', de: 'de' };
// Mensagem junto ao botão de pagar, no idioma da página de vendas
const AVISO = {
  en: 'Right after payment you will receive an email to access Oasis Mind. Cancel anytime in 2 clicks.',
  es: 'Justo después del pago recibirás un email para acceder a Oasis Mind. Cancela cuando quieras en 2 clics.',
  pt: 'Logo após o pagamento recebe um email para aceder ao Oasis Mind. Cancele quando quiser em 2 cliques.',
  fr: 'Juste après le paiement, vous recevrez un e-mail pour accéder à Oasis Mind. Résiliable à tout moment en 2 clics.',
  de: 'Direkt nach der Zahlung erhältst du eine E-Mail mit deinem Zugang zu Oasis Mind. Jederzeit mit 2 Klicks kündbar.'
};
// Visual do checkout só para o Oasis (não mexe na marca da conta Stripe inteira)
const MARCA = {
  'branding_settings[display_name]': 'Oasis Mind',
  'branding_settings[background_color]': '#FBF8F3',
  'branding_settings[button_color]': '#7C3AED',
  'branding_settings[border_style]': 'rounded',
  'branding_settings[font_family]': 'inter',
  'branding_settings[logo][type]': 'url',
  'branding_settings[logo][url]': 'https://oasismind.vercel.app/vendas/assets/logo.png'
};
const VERSAO_MARCA = '2025-09-30.clover';
async function criarSessao(email, lang, origem) {
  const site = env('SITE_URL', 'https://oasismind.vercel.app');
  const p = {
    mode: 'subscription',
    'line_items[0][price]': env('STRIPE_PRICE_ID'),
    'line_items[0][quantity]': '1',
    allow_promotion_codes: 'true',
    success_url: `${site}/?pago=1#hoje`,
    cancel_url: origem === 'vendas' ? env('SALES_URL', 'https://oasismind.eu/') : `${site}/#hoje`,
    'subscription_data[metadata][app]': 'oasis',
    locale: LOCALES[lang] || 'auto'
  };
  if (email) p.customer_email = email;
  p['custom_text[submit][message]'] = AVISO[lang] || AVISO.en;
  try {
    return (await stripe('checkout/sessions', { ...p, ...MARCA }, 'POST', VERSAO_MARCA)).url;
  } catch (e) {
    // Se a Stripe recusar o visual, o pagamento continua a funcionar com o padrão
    console.error('checkout marca', e.message);
    return (await stripe('checkout/sessions', p)).url;
  }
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
