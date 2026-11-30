// POST /api/cancel  { email, type: 'cancel' | 'withdraw', name? }
// Página pública "Cancel contract here" (§ 312k BGB / função de desistência art. 11a da Diretiva 2011/83/UE).
// - cancel: cancela no fim do período pago (cancel_at_period_end).
// - withdraw: até 14 dias após o início -> cancela já e reembolsa 100% do primeiro pagamento.
// A resposta é sempre genérica (não revela se o email tem assinatura); os detalhes vão por email.
import { env, db, stripe, json, enviarEmail } from './_lib.js';

const DIA = 86400;
const fmt = s => new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

async function processar(email, tipo) {
  const linhas = await db(`purchases?select=stripe_customer_id,stripe_subscription_id,provider&email=eq.${encodeURIComponent(email)}&stripe_subscription_id=not.is.null`);
  const p = linhas.find(x => x.provider === 'stripe') || linhas[0];
  if (!p) return { found: false };
  const sub = await stripe(`subscriptions/${p.stripe_subscription_id}`);
  const fim = sub.items?.data?.[0]?.current_period_end || sub.current_period_end;
  if (sub.status === 'canceled') return { found: true, result: 'already', fim };
  const dentro14 = Date.now() / 1000 - (sub.start_date || sub.created) <= 14 * DIA;

  if (tipo === 'withdraw' && dentro14) {
    let reembolso = 0;
    const charges = await stripe(`charges?customer=${encodeURIComponent(sub.customer)}&limit=10`);
    const c = (charges.data || []).find(x => x.status === 'succeeded' && x.amount > x.amount_refunded && x.created >= (sub.start_date || sub.created) - 3600);
    if (c) {
      const r = await stripe('refunds', { charge: c.id, reason: 'requested_by_customer', 'metadata[motivo]': 'withdrawal_14_days' });
      reembolso = r.amount || 0;
    }
    await stripe(`subscriptions/${sub.id}`, null, 'DELETE');
    return { found: true, result: 'withdrawn', reembolso, moeda: (c?.currency || 'eur').toUpperCase() };
  }
  if (!sub.cancel_at_period_end) await stripe(`subscriptions/${sub.id}`, { cancel_at_period_end: 'true' });
  return { found: true, result: tipo === 'withdraw' ? 'late_withdraw' : 'cancelled', fim };
}

function textoEmail(r, ref, quando, tipo) {
  const cab = `Reference: ${ref}\nReceived: ${quando}\nRequest: ${tipo === 'withdraw' ? 'Withdrawal from contract' : 'Cancellation'}\n\n`;
  if (r.result === 'withdrawn') return cab + `Your withdrawal has been processed. Your Oasis Mind subscription has ended and your access has been closed.\n` + (r.reembolso ? `A full refund of ${(r.reembolso / 100).toFixed(2)} ${r.moeda} has been issued to your original payment method. It usually appears within 5–10 business days.\n` : `There was no payment to refund.\n`);
  if (r.result === 'late_withdraw') return cab + `The 14-day withdrawal period for your subscription has already expired, so we have processed your request as a cancellation.\nYour subscription will end on ${fmt(r.fim)}. You keep access until then and will not be charged again.\n`;
  if (r.result === 'already') return cab + `Your subscription was already cancelled. You will not be charged again.\n`;
  return cab + `Your cancellation is confirmed. Your subscription will end on ${fmt(r.fim)}. You keep full access until then and will not be charged again.\nChanged your mind? You can resume anytime before that date in the app under Settings → Manage subscription.\n`;
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  const tipo = body.type === 'withdraw' ? 'withdraw' : 'cancel';
  const nome = String(body.name || '').slice(0, 120);
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return json({ error: 'invalid_email' }, 400);

  const recebido = new Date();
  const ref = 'OM-' + recebido.getTime().toString(36).toUpperCase();
  const quando = recebido.toUTCString();
  let r = { found: false }, erro = null;
  try { r = await processar(email, tipo); } catch (e) { erro = e.message; console.error('cancel', ref, e.message); }

  // Confirmação ao cliente (só se houver assinatura) e registo para o suporte (sempre)
  try {
    if (r.found) await enviarEmail({ to: email, subject: `Oasis Mind — your ${tipo === 'withdraw' ? 'withdrawal' : 'cancellation'} is confirmed (${ref})`, text: `Hi${nome ? ' ' + nome : ''},\n\n${textoEmail(r, ref, quando, tipo)}\nQuestions? Just reply to this email.\n\nOasis Mind · Zentury Company\nhttps://oasismind.eu`, replyTo: env('SMTP_USER', 'support@oasismind.eu') });
    await enviarEmail({ to: env('SMTP_USER', 'support@oasismind.eu'), subject: `[Oasis] ${tipo} ${ref} ${r.found ? r.result : 'SEM ASSINATURA'}${erro ? ' ERRO' : ''}`, text: `Email: ${email}\nNome: ${nome}\nTipo: ${tipo}\nRecebido: ${quando}\nResultado: ${JSON.stringify(r)}\nErro: ${erro || '-'}\n${erro || !r.found ? '\nVERIFICAR MANUALMENTE.' : ''}` });
  } catch (e) { console.error('cancel email', ref, e.message); }

  const message = tipo === 'withdraw'
    ? 'We have received your withdrawal. If there is an active subscription for this email, it has been ended and your first payment is being refunded in full. You will receive a confirmation by email.'
    : 'We have received your cancellation. If there is an active subscription for this email, it will end at the close of the current paid period and you will not be charged again. You will receive a confirmation by email.';
  return json({ ok: true, reference: ref, receivedAt: recebido.toISOString(), message });
}
