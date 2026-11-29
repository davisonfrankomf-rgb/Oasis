// Abre o portal da Stripe para a pessoa trocar o cartão, ver faturas ou cancelar.
// POST /api/portal com Authorization: Bearer <token da sessão> -> { url }
// Ative o portal em Stripe > Settings > Billing > Customer portal.
import { env, db, stripe, userFromRequest, json } from './_lib.js';

export async function POST(req) {
  try {
    const user = await userFromRequest(req);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const [p] = await db(`purchases?select=stripe_customer_id&email=eq.${encodeURIComponent(user.email)}&stripe_customer_id=not.is.null`);
    if (!p) return json({ error: 'no_customer' }, 404);
    const s = await stripe('billing_portal/sessions', { customer: p.stripe_customer_id, return_url: `${env('SITE_URL', 'https://oasismind.vercel.app')}/#ajustes` });
    return json({ url: s.url });
  } catch (e) {
    console.error('portal', e.message);
    return json({ error: 'portal_failed' }, 500);
  }
}
