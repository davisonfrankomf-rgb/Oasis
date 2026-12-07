// Webhook da Cakto: libera, renova ou fecha o acesso ao Oasis Mind.
// URL para cadastrar na Cakto: https://oasismind.eu/api/cakto-webhook
// Eventos: purchase_approved, subscription_renewed, subscription_late_recovered, subscription_resumed,
//          subscription_canceled, refund, chargeback
// Variáveis: CAKTO_WEBHOOK_SECRET (o "secret" que a Cakto mostra no webhook), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL
// Opcional: CAKTO_OFERTA_MENSAL, CAKTO_OFERTA_SEMESTRAL, CAKTO_OFERTA_ANUAL (IDs das ofertas; padrão = IDs dos links de checkout atuais)
//
// Regra de acesso: cada pagamento aprovado libera até o fim do período pago + 3 dias de tolerância
// (current_period_end). Cancelar não fecha o acesso na hora: ele termina sozinho no fim do período.
// Reembolso e chargeback fecham na hora.
import crypto from 'node:crypto';
import { env, db, json } from './_lib.js';

const MESES = { monthly: 1, semiannual: 6, annual: 12 };
const TOLERANCIA_DIAS = 3;
const LIBERA = ['purchase_approved', 'subscription_renewed', 'subscription_late_recovered', 'subscription_resumed'];
const FECHA = ['refund', 'chargeback'];

function igual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Aceita os dois métodos da Cakto: cabeçalho X-Cakto-Signature (v1=HMAC de "timestamp.corpo") ou o campo "secret" do corpo
function origemValida(raw, corpo, headers, segredo) {
  if (!segredo) return false;
  const sig = headers.get('x-cakto-signature');
  const ts = headers.get('x-cakto-timestamp');
  if (sig && ts && Math.abs(Date.now() / 1000 - Number(ts)) <= 300) {
    const esperado = 'v1=' + crypto.createHmac('sha256', segredo).update(`${ts}.${raw}`).digest('hex');
    if (sig.split(',').some(s => igual(s.trim(), esperado))) return true;
  }
  return igual(corpo.secret, segredo);
}

function planoDa(d) {
  const id = String(d.offer?.id || '');
  if (id && id === env('CAKTO_OFERTA_ANUAL', 'yb6ocuv')) return 'annual';
  if (id && id === env('CAKTO_OFERTA_SEMESTRAL', 'a2s8pzo')) return 'semiannual';
  if (id && id === env('CAKTO_OFERTA_MENSAL', '7itrbht')) return 'monthly';
  const nome = `${d.offer?.name || ''} ${d.product?.name || ''}`.toLowerCase();
  if (/anual/.test(nome)) return 'annual';
  if (/semestr/.test(nome)) return 'semiannual';
  const preco = Number(d.offer?.price ?? d.baseAmount ?? d.amount ?? 0);
  if (preco >= 200) return 'annual';
  if (preco >= 100) return 'semiannual';
  return 'monthly';
}

function fimDoPeriodo(d, plano) {
  const base = new Date(d.paidAt || d.createdAt || Date.now());
  const ini = isNaN(base) || base > new Date() ? new Date() : base;
  const fim = new Date(ini);
  fim.setMonth(fim.getMonth() + MESES[plano]);
  fim.setDate(fim.getDate() + TOLERANCIA_DIAS);
  return fim.toISOString();
}

async function gravar(email, dados) {
  // Acessos de administrador nunca são alterados por pagamentos
  const adm = await db(`purchases?select=email&provider=eq.admin&email=eq.${encodeURIComponent(email)}`);
  if (adm.length) return 'admin';
  await db('purchases?on_conflict=email,product', {
    method: 'POST', prefer: 'resolution=merge-duplicates',
    body: [{ email, product: 'oasis', provider: 'cakto', updated_at: new Date().toISOString(), ...dados }]
  });
  return 'ok';
}

// Manda o código de acesso para a pessoa entrar no app com o e-mail da compra
async function enviarCodigo(email) {
  const site = env('SITE_URL', 'https://oasismind.vercel.app');
  const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/otp?redirect_to=${encodeURIComponent(site + '/')}`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, create_user: true })
  });
  if (!r.ok) console.error('codigo de acesso', r.status, await r.text());
}

// Registro de cada aviso recebido (sem dados pessoais), para conferir a integração sem depender dos logs da Vercel
async function registrar(event, ref, result) {
  try { await db('webhook_events', { method: 'POST', body: [{ provider: 'cakto', event: event || null, ref: ref || null, result: String(result).slice(0, 300) }] }); }
  catch (e) { console.error('registro webhook', e.message); }
}

export function GET() { return new Response('ok'); }

export async function POST(req) {
  const raw = await req.text();
  let corpo;
  try { corpo = JSON.parse(raw); } catch { await registrar(null, null, 'json_invalido'); return new Response('json inválido', { status: 400 }); }
  const segredo = env('CAKTO_WEBHOOK_SECRET', '').trim();
  if (!origemValida(raw, corpo, req.headers, segredo)) {
    // Diagnóstico sem expor a chave: onde a Cakto mandou a chave e os tamanhos
    const cab = [...req.headers.keys()].filter(k => /cakto|signature|secret|token|auth/i.test(k)).join('+') || 'nenhum';
    const corpoSecret = typeof corpo.secret === 'string' ? corpo.secret.length : 'ausente';
    const chavesCorpo = Object.keys(corpo).join('+');
    await registrar(corpo.event, corpo.data?.id, segredo
      ? `segredo_nao_confere|vercel=${segredo.length}|corpo=${corpoSecret}|cab=${cab}|campos=${chavesCorpo}`
      : 'segredo_nao_configurado_na_vercel');
    return new Response('origem inválida', { status: 401 });
  }

  const ev = corpo.event, d = corpo.data || {};
  const email = String(d.customer?.email || d.customerEmail || '').trim().toLowerCase();
  try {
    if (!email) { await registrar(ev, d.id, 'sem_email'); return json({ ok: true }); }
    if (LIBERA.includes(ev)) {
      // Pagamento de assinatura ainda não confirmado não libera
      if (ev === 'purchase_approved' && d.status && d.status !== 'paid') { await registrar(ev, d.id, 'ignorado_status_' + d.status); return json({ ok: true }); }
      const plan = planoDa(d);
      const antes = await db(`purchases?select=status,current_period_end&email=eq.${encodeURIComponent(email)}&product=eq.oasis`);
      const r = await gravar(email, { status: 'active', plan, order_id: d.refId || d.id || null, current_period_end: fimDoPeriodo(d, plan) });
      const jaTinhaAcesso = antes[0]?.status === 'active' && (!antes[0].current_period_end || new Date(antes[0].current_period_end) > new Date());
      if (r === 'ok' && ev === 'purchase_approved' && !jaTinhaAcesso) await enviarCodigo(email);
      await registrar(ev, d.id, r === 'admin' ? 'admin_inalterado' : 'acesso_liberado_' + plan);
    } else if (FECHA.includes(ev)) {
      const r = await gravar(email, { status: 'revoked' });
      await registrar(ev, d.id, r === 'admin' ? 'admin_inalterado' : 'acesso_fechado');
    } else {
      await registrar(ev, d.id, 'recebido_sem_acao');
    }
    // subscription_canceled, subscription_late, subscription_renewal_refused: o acesso termina sozinho no fim do período pago
    console.log('cakto', ev, d.id, email.replace(/^(.).*(@.*)$/, '$1***$2'));
    return json({ ok: true });
  } catch (e) {
    console.error('cakto webhook', ev, e.message);
    await registrar(ev, d.id, 'erro: ' + e.message);
    return json({ error: 'failed' }, 500);
  }
}
