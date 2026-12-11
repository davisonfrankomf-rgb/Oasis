// Webhook da Wiven: libera, renova ou fecha o acesso ao Oasis Mind.
// URL para cadastrar na Wiven: https://oasismind.eu/api/wiven-webhook?k=<WIVEN_WEBHOOK_TOKEN>
// Origem aceita se o ?k= da URL OU o campo "token" do corpo for igual a WIVEN_WEBHOOK_TOKEN (Vercel).
//
// Regra de acesso (igual à Cakto): cada pagamento libera até o fim do período pago + 3 dias de tolerância.
// Cancelar não fecha na hora (o acesso termina sozinho). Expirar, reembolso concluído e chargeback fecham na hora.
import crypto from 'node:crypto';
import { env, db, json } from './_lib.js';

const TOLERANCIA_DIAS = 3;

function igual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Plano e duração vêm do próprio intervalo da assinatura (MONTHS/YEARS + intervalCount)
function periodo(sub) {
  const tipo = String(sub?.intervalType || 'MONTHS').toUpperCase();
  const n = Math.max(1, Number(sub?.intervalCount) || 1);
  const meses = /YEAR/.test(tipo) ? 12 * n : /WEEK/.test(tipo) ? 0 : /DAY/.test(tipo) ? 0 : n;
  const dias = /WEEK/.test(tipo) ? 7 * n : /DAY/.test(tipo) ? n : 0;
  const plan = meses >= 12 ? 'annual' : meses >= 6 ? 'semiannual' : meses >= 3 ? 'quarterly' : 'monthly';
  return { meses, dias, plan };
}

function fimDoPeriodo(pagoEm, p) {
  const base = new Date(pagoEm || Date.now());
  const ini = isNaN(base) || base > new Date() ? new Date() : base;
  const fim = new Date(ini);
  fim.setMonth(fim.getMonth() + p.meses);
  fim.setDate(fim.getDate() + p.dias + TOLERANCIA_DIAS);
  return fim.toISOString();
}

async function gravar(email, dados) {
  const adm = await db(`purchases?select=email&provider=eq.admin&email=eq.${encodeURIComponent(email)}`);
  if (adm.length) return 'admin';
  await db('purchases?on_conflict=email,product', {
    method: 'POST', prefer: 'resolution=merge-duplicates',
    body: [{ email, product: 'oasis', provider: 'wiven', updated_at: new Date().toISOString(), ...dados }]
  });
  return 'ok';
}

async function enviarCodigo(email) {
  const site = env('SITE_URL', 'https://app.oasismind.eu');
  const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/otp?redirect_to=${encodeURIComponent(site + '/')}`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, create_user: true })
  });
  if (!r.ok) console.error('codigo de acesso', r.status, await r.text());
}

// Registro sem dados pessoais; o corpo completo só é guardado para eventos que ainda não tratamos
async function registrar(evento, ref, result, corpo = null) {
  try {
    await db('webhook_events', { method: 'POST', body: [{ provider: 'wiven', event: evento || null, ref: ref || null, result: String(result).slice(0, 300), payload: corpo }] });
  } catch (e) { console.error('registro wiven', e.message); }
}

export function GET() { return new Response('ok'); }

export async function POST(req) {
  const raw = await req.text();
  let c;
  try { c = JSON.parse(raw); } catch { await registrar(null, null, 'json_invalido'); return new Response('json inválido', { status: 400 }); }

  const segredo = env('WIVEN_WEBHOOK_TOKEN', '').trim();
  const k = new URL(req.url).searchParams.get('k') || '';
  const ev = String(c.event || '').toUpperCase();
  const t = c.transaction || {}, sub = c.subscription || null;
  const ref = t.id || c.orderId || null;
  if (!segredo) { await registrar(ev, ref, 'token_nao_configurado_na_vercel'); return new Response('não configurado', { status: 401 }); }
  if (!igual(k, segredo) && !igual(c.token, segredo)) {
    await registrar(ev, ref, `token_nao_confere|url=${k.length}|corpo=${String(c.token || '').length}|vercel=${segredo.length}`);
    return new Response('origem inválida', { status: 401 });
  }

  const email = String(c.client?.email || '').trim().toLowerCase();
  if (!email) { await registrar(ev, ref, 'sem_email'); return json({ ok: true }); }

  try {
    const pago = /TRANSACTION_PAID|PAYMENT_PAID|ORDER_PAID|APPROVED/.test(ev) || /SUBSCRIPTION_(RENEWED|STARTED|ACTIVATED|RESUMED)/.test(ev);
    // CHARGEBACK_UPDATED não fecha: o acesso já fechou no CHARGEBACK_CREATED e a atualização pode ser a disputa ganha
    const fecha = /REFUND_(COMPLETED|DONE|CONCLUDED)|REFUNDED|CHARGEBACK_CREATED|SUBSCRIPTION_EXPIRED/.test(ev);
    if (pago) {
      if (t.status && !/COMPLETED|PAID|APPROVED/i.test(t.status)) { await registrar(ev, ref, 'ignorado_status_' + t.status); return json({ ok: true }); }
      const p = periodo(sub);
      const antes = await db(`purchases?select=status,current_period_end&email=eq.${encodeURIComponent(email)}&product=eq.oasis`);
      const r = await gravar(email, { status: 'active', plan: p.plan, order_id: c.orderId || t.id || null, current_period_end: fimDoPeriodo(t.payedAt || sub?.startAt, p) });
      const tinha = antes[0]?.status === 'active' && (!antes[0].current_period_end || new Date(antes[0].current_period_end) > new Date());
      if (r === 'ok' && !tinha) await enviarCodigo(email);
      await registrar(ev, ref, r === 'admin' ? 'admin_inalterado' : 'acesso_liberado_' + p.plan);
    } else if (fecha) {
      const r = await gravar(email, { status: 'revoked' });
      await registrar(ev, ref, r === 'admin' ? 'admin_inalterado' : 'acesso_fechado');
    } else if (/CANCEL/.test(ev)) {
      await registrar(ev, ref, 'cancelada_acesso_ate_fim_do_periodo');
    } else {
      // Evento ainda não mapeado: guarda o corpo sem dados pessoais do cliente para análise
      const { client, producer, ...resto } = c;
      await registrar(ev, ref, 'recebido_sem_acao', { ...resto, token: undefined });
    }
    return json({ ok: true });
  } catch (e) {
    console.error('wiven webhook', ev, e.message);
    await registrar(ev, ref, 'erro: ' + e.message);
    return json({ error: 'failed' }, 500);
  }
}
