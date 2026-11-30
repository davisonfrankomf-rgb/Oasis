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
  const rows = await db(`purchases?select=status&status=eq.active&email=eq.${encodeURIComponent(email)}`);
  return rows.length > 0;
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
