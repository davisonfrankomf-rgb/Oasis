// TEMPORÁRIO: testa a Conversions API com um evento de teste (não conta para os anúncios). Remover depois do teste.
import { metaCompra, json } from './_lib.js';
export async function GET(req) {
  const ua = req.headers.get('user-agent') || '';
  const r = await metaCompra({ id: 'cs_test_' + Date.now(), currency: 'eur', amount_total: 990, metadata: { ad_consent: '1', fbp: 'fb.1.' + Date.now() + '.123456789', ua, ip: (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() }, customer_details: { address: { country: 'IE' } } }, 'teste@oasismind.eu', 'TEST20261201');
  return json({ token: !!process.env.META_CAPI_TOKEN, meta: r || 'sem token' });
}
