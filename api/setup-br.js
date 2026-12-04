// TEMPORÁRIO: cria os preços em reais na Stripe. Remover depois de usar.
import { stripe, json } from './_lib.js';
const PRODUTO = 'prod_VijM4pDNOPnCdU';
const PLANOS = [
  { key: 'oasis_br_mensal', unit_amount: 2990, interval: 'month', interval_count: 1, nickname: 'Brasil mensal' },
  { key: 'oasis_br_trimestral', unit_amount: 8522, interval: 'month', interval_count: 3, nickname: 'Brasil trimestral (-5%)' },
  { key: 'oasis_br_anual', unit_amount: 30498, interval: 'year', interval_count: 1, nickname: 'Brasil anual (-15%)' }
];
export async function GET(req) {
  if (new URL(req.url).searchParams.get('t') !== '662a33fa5e2300d1f1d6e82f') return new Response('não', { status: 404 });
  const conta = await stripe('account');
  const out = { country: conta.country, default_currency: conta.default_currency, prices: {} };
  for (const p of PLANOS) {
    const ja = await stripe('prices?lookup_keys[]=' + p.key + '&active=true');
    if (ja.data?.length) { out.prices[p.key] = ja.data[0].id; continue; }
    const r = await stripe('prices', { product: PRODUTO, currency: 'brl', unit_amount: String(p.unit_amount), 'recurring[interval]': p.interval, 'recurring[interval_count]': String(p.interval_count), lookup_key: p.key, nickname: p.nickname });
    out.prices[p.key] = r.id;
  }
  return json(out);
}
