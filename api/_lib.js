import crypto from 'node:crypto';
// Funções partilhadas pelas rotas /api (o "_" no nome impede a Vercel de expor este ficheiro como rota).

export const env = (k, d = '') => process.env[k] || d;

const svcHeaders = () => ({
  apikey: env('SUPABASE_SERVICE_ROLE_KEY'),
  Authorization: `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`,
  'Content-Type': 'application/json'
});

// Chamada REST ao Supabase com a service role (ignora RLS: usar só no servidor)
export async function db(path, { method = 'GET', body, prefer } = {}) {
  const headers = svcHeaders();
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`supabase ${r.status} ${await r.text()}`);
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}

// Valida o token de sessão enviado pelo app e devolve { id, email }
export async function userFromRequest(req) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, {
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: `Bearer ${token}` }
  });
  if (!r.ok) return null;
  const u = await r.json();
  return u?.id ? { id: u.id, email: (u.email || '').toLowerCase() } : null;
}

export async function hasAccess(email) {
  // Ativo e dentro do período pago (sem data = acesso sem prazo, ex.: administrador)
  const rows = await db(`purchases?select=status,current_period_end&status=eq.active&email=eq.${encodeURIComponent(email)}`);
  return rows.some(r => !r.current_period_end || new Date(r.current_period_end) > new Date());
}

// Chamada à API da Stripe (formulário x-www-form-urlencoded, sem dependências)
export async function stripe(path, params = null, method = params ? 'POST' : 'GET', version = '') {
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded', ...(version ? { 'Stripe-Version': version } : {}) },
    body
  });
  const out = await r.json();
  if (!r.ok) throw new Error(`stripe ${r.status} ${out?.error?.message || ''}`);
  return out;
}

export const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

// Envio de emails transacionais pela caixa support@oasismind.eu (Hostinger).
// Variáveis: SMTP_PASS (obrigatória), SMTP_HOST, SMTP_USER. Sem SMTP_PASS o envio é ignorado e registado no log.
export async function enviarEmail({ to, subject, text, html, replyTo }) {
  if (!env('SMTP_PASS')) { console.warn('email não enviado (SMTP_PASS em falta):', subject, to); return false; }
  const { default: nodemailer } = await import('nodemailer');
  const t = nodemailer.createTransport({
    host: env('SMTP_HOST', 'smtp.hostinger.com'), port: 465, secure: true,
    auth: { user: env('SMTP_USER', 'support@oasismind.eu'), pass: env('SMTP_PASS') }
  });
  await t.sendMail({ from: `Oasis Mind <${env('SMTP_USER', 'support@oasismind.eu')}>`, to, subject, text, html, replyTo });
  return true;
}

// Conversions API da Meta: evento Purchase do lado do servidor (email só em hash SHA-256)
export async function metaCompra(o, email, testCode = '') {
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
      custom_data: { currency: (o.currency || "brl").toUpperCase(), value: (o.amount_total ?? 2990) / 100, content_name: 'Oasis Mind', content_type: 'product' }
    }],
    access_token: token
  };
  if (testCode || env('META_TEST_EVENT_CODE')) corpo.test_event_code = testCode || env('META_TEST_EVENT_CODE');
  try {
    const r = await fetch(`https://graph.facebook.com/v22.0/${env('META_PIXEL_ID', '1943132860146771')}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const txt = await r.text();
    if (!r.ok) console.error('meta capi', r.status, txt); else console.log('meta capi ok', o.id);
    return { status: r.status, body: txt };
  } catch (e) { console.error('meta capi', e.message); return { error: e.message }; }
}

