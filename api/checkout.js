// Cria a sessão de pagamento da Stripe (assinatura mensal) e devolve o link.
// POST /api/checkout  { email? }  (com ou sem sessão)  -> { url }
// GET  /api/checkout?email=...  -> redireciona direto para a Stripe (útil em botões da página de vendas)
// Variáveis: STRIPE_SECRET_KEY, STRIPE_PRICE_ID, SITE_URL
import { env, stripe, userFromRequest, json } from './_lib.js';

const LOCALES = { en: 'en', es: 'es', pt: 'pt', fr: 'fr', de: 'de' };
// Mensagem junto ao botão de pagar, no idioma da página de vendas
const AVISO = {
  en: 'Right after payment you will receive an email to access Oasis Mind. Cancel anytime in 2 clicks. 14-day money-back guarantee. By subscribing you agree to our [Terms](https://oasismind.eu/terms) and [Privacy Policy](https://oasismind.eu/privacy).',
  es: 'Justo después del pago recibirás un email para acceder a Oasis Mind. Cancela cuando quieras en 2 clics. Garantía de devolución de 14 días. Al suscribirte aceptas nuestros [Términos](https://oasismind.eu/terms) y la [Política de privacidad](https://oasismind.eu/privacy).',
  pt: 'Logo após o pagamento recebe um email para aceder ao Oasis Mind. Cancele quando quiser em 2 cliques. Garantia de reembolso de 14 dias. Ao subscrever aceita os nossos [Termos](https://oasismind.eu/terms) e a [Política de privacidade](https://oasismind.eu/privacy).',
  fr: 'Juste après le paiement, vous recevrez un e-mail pour accéder à Oasis Mind. Résiliable à tout moment en 2 clics. Satisfait ou remboursé 14 jours. En vous abonnant, vous acceptez nos [Conditions](https://oasismind.eu/terms) et notre [Politique de confidentialité](https://oasismind.eu/privacy).',
  de: 'Direkt nach der Zahlung erhältst du eine E-Mail mit deinem Zugang zu Oasis Mind. Jederzeit mit 2 Klicks kündbar. 14 Tage Geld-zurück-Garantie. Mit dem Abo akzeptierst du unsere [AGB](https://oasismind.eu/terms) und die [Datenschutzerklärung](https://oasismind.eu/privacy).'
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
async function criarSessao(email, lang, origem, anuncio = null) {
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
  // Só com consentimento na página de vendas: dados para a Meta atribuir a compra ao anúncio (enviados pelo webhook)
  if (anuncio) for (const [k, v] of Object.entries(anuncio)) if (v) p[`metadata[${k}]`] = String(v).slice(0, 490);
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
    const anuncio = q.get('ad') === '1' ? {
      ad_consent: '1',
      fbp: q.get('fbp') || '',
      fbc: q.get('fbc') || '',
      ip: (req.headers.get('x-forwarded-for') || '').split(',')[0].trim(),
      ua: req.headers.get('user-agent') || ''
    } : null;
    const url = await criarSessao(/^\S+@\S+\.\S+$/.test(email) ? email : '', q.get('lang'), q.get('from'), anuncio);
    return Response.redirect(url, 303);
  } catch (e) {
    console.error('checkout', e.message);
    return new Response('Checkout indisponível', { status: 500 });
  }
}
