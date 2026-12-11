// POST /api/cancel  { email, type: 'cancel' | 'withdraw', name? }
// Página pública "Cancelar assinatura" (CDC art. 49 — direito de arrependimento em 7 dias).
// - cancel: cancela no fim do período pago (cancel_at_period_end).
// - withdraw: até 7 dias após a assinatura -> cancela já e reembolsa 100% do pagamento.
// A resposta é sempre genérica (não revela se o email tem assinatura); os detalhes vão por email.
import { env, db, stripe, json, enviarEmail } from './_lib.js';

const DIA = 86400;
const fmt = s => new Date(s * 1000).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });

async function processar(email, tipo) {
  // Assinaturas da Cakto: o cancelamento/reembolso é feito no painel da Cakto pelo suporte (pedido sinalizado por e-mail)
  const cakto = await db(`purchases?select=status,current_period_end,updated_at,provider&provider=in.(cakto,wiven)&email=eq.${encodeURIComponent(email)}`);
  if (cakto.length) {
    const fim = cakto[0].current_period_end ? Math.floor(new Date(cakto[0].current_period_end) / 1000) - 3 * DIA : null;
    return { found: true, result: tipo === 'withdraw' ? 'cakto_withdraw' : 'cakto_cancel', fim, manual: true, plataforma: cakto[0].provider === 'wiven' ? 'WIVEN' : 'CAKTO' };
  }
  const linhas = await db(`purchases?select=stripe_customer_id,stripe_subscription_id,provider&email=eq.${encodeURIComponent(email)}&stripe_subscription_id=not.is.null`);
  const p = linhas.find(x => x.provider === 'stripe') || linhas[0];
  if (!p) return { found: false };
  const sub = await stripe(`subscriptions/${p.stripe_subscription_id}`);
  const fim = sub.items?.data?.[0]?.current_period_end || sub.current_period_end;
  if (sub.status === 'canceled') return { found: true, result: 'already', fim };
  const dentro14 = Date.now() / 1000 - (sub.start_date || sub.created) <= 7 * DIA;

  if (tipo === 'withdraw' && dentro14) {
    let reembolso = 0;
    const charges = await stripe(`charges?customer=${encodeURIComponent(sub.customer)}&limit=10`);
    const c = (charges.data || []).find(x => x.status === 'succeeded' && x.amount > x.amount_refunded && x.created >= (sub.start_date || sub.created) - 3600);
    if (c) {
      const r = await stripe('refunds', { charge: c.id, reason: 'requested_by_customer', 'metadata[motivo]': 'arrependimento_7_dias' });
      reembolso = r.amount || 0;
    }
    await stripe(`subscriptions/${sub.id}`, null, 'DELETE');
    return { found: true, result: 'withdrawn', reembolso, moeda: (c?.currency || 'brl').toUpperCase() };
  }
  if (!sub.cancel_at_period_end) await stripe(`subscriptions/${sub.id}`, { cancel_at_period_end: 'true' });
  return { found: true, result: tipo === 'withdraw' ? 'late_withdraw' : 'cancelled', fim };
}

function textoEmail(r, ref, quando, tipo) {
  const cab = `Protocolo: ${ref}\nRecebido em: ${quando}\nPedido: ${tipo === 'withdraw' ? 'Desistência da compra (arrependimento)' : 'Cancelamento'}\n\n`;
  if (r.result === 'withdrawn') return cab + `Sua desistência foi processada. Sua assinatura do Oasis Mind foi encerrada e o acesso foi fechado.\n` + (r.reembolso ? `Devolvemos 100% do valor (R$ ${(r.reembolso / 100).toFixed(2).replace('.', ',')}) no mesmo meio de pagamento. No cartão, o estorno pode levar até duas faturas para aparecer, conforme a operadora.\n` : `Não havia pagamento a devolver.\n`);
  if (r.result === 'late_withdraw') return cab + `O prazo de 7 dias para desistir da compra já passou, então registramos seu pedido como cancelamento.\nSua assinatura termina em ${fmt(r.fim)}. Você continua com acesso até lá e não será cobrado de novo.\n`;
  if (r.result === 'cakto_withdraw') return cab + `Recebemos sua desistência. Se ela estiver dentro dos 7 dias da compra, vamos encerrar sua assinatura e devolver 100% do valor pago no mesmo meio de pagamento em até 1 dia útil. Se o prazo já tiver passado, registramos o pedido como cancelamento: você não será cobrado de novo e mantém o acesso até o fim do período pago. Você vai receber a confirmação por e-mail. No cartão, o estorno pode levar até duas faturas para aparecer, conforme a operadora.\n`;
  if (r.result === 'cakto_cancel') return cab + `Recebemos seu cancelamento. Vamos encerrar a renovação automática em até 1 dia útil e você não será cobrado de novo.` + (r.fim ? ` Você continua com acesso completo até ${fmt(r.fim)}.` : '') + `\n`;
  if (r.result === 'already') return cab + `Sua assinatura já estava cancelada. Você não será cobrado de novo.\n`;
  return cab + `Seu cancelamento está confirmado. Sua assinatura termina em ${fmt(r.fim)}. Você continua com acesso completo até lá e não será cobrado de novo.\nMudou de ideia? Você pode reativar antes dessa data no app, em Ajustes → Gerenciar assinatura.\n`;
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  const tipo = body.type === 'withdraw' ? 'withdraw' : 'cancel';
  const nome = String(body.name || '').slice(0, 120);
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return json({ error: 'invalid_email' }, 400);

  const recebido = new Date();
  const ref = 'OM-' + recebido.getTime().toString(36).toUpperCase();
  const quando = recebido.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'long', timeStyle: 'medium' }) + ' (horário de Brasília)';
  let r = { found: false }, erro = null;
  try { r = await processar(email, tipo); } catch (e) { erro = e.message; console.error('cancel', ref, e.message); }

  // Confirmação ao cliente (só se houver assinatura) e registo para o suporte (sempre)
  try {
    if (r.found) await enviarEmail({ to: email, subject: `Oasis Mind — ${tipo === 'withdraw' ? 'sua desistência' : 'seu cancelamento'} está confirmado (${ref})`, text: `Olá${nome ? ' ' + nome : ''},\n\n${textoEmail(r, ref, quando, tipo)}\nDúvidas? É só responder este e-mail.\n\nOasis Mind · Zentury Company\nhttps://oasismind.eu`, replyTo: env('SMTP_USER', 'support@oasismind.eu') });
    await enviarEmail({ to: env('SMTP_USER', 'support@oasismind.eu'), subject: `[Oasis] ${r.manual ? 'AÇÃO NA ' + (r.plataforma || 'CAKTO') + ': ' + (tipo === 'withdraw' ? 'cancelar e reembolsar' : 'cancelar assinatura') + ' — ' : ''}${tipo} ${ref} ${r.found ? r.result : 'SEM ASSINATURA'}${erro ? ' ERRO' : ''}`, text: `Email: ${email}\nNome: ${nome}\nTipo: ${tipo}\nRecebido: ${quando}\nResultado: ${JSON.stringify(r)}\nErro: ${erro || '-'}\n${erro || !r.found ? '\nVERIFICAR MANUALMENTE.' : ''}${r.manual ? '\nCancele a assinatura deste e-mail no painel da ' + (r.plataforma === 'WIVEN' ? 'Wiven' : 'Cakto') + (tipo === 'withdraw' ? ' e faça o reembolso integral (arrependimento, 7 dias).' : ' (sem reembolso; o acesso termina sozinho no fim do período).') + ' Prazo prometido ao cliente: 1 dia útil.' : ''}` });
  } catch (e) { console.error('cancel email', ref, e.message); }

  const message = tipo === 'withdraw'
    ? 'Recebemos sua desistência. Se houver uma assinatura ativa com este e-mail, ela foi encerrada e o valor pago está sendo devolvido integralmente. Você vai receber a confirmação por e-mail.'
    : 'Recebemos seu cancelamento. Se houver uma assinatura ativa com este e-mail, ela termina no fim do período já pago e você não será cobrado de novo. Você vai receber a confirmação por e-mail.';
  return json({ ok: true, reference: ref, receivedAt: recebido.toISOString(), message });
}
