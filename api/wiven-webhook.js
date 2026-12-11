// Webhook da Wiven — fase de captura.
// Guarda cada aviso recebido (corpo e cabeçalhos relevantes) em webhook_events para mapearmos o formato.
// Ainda NÃO libera nem fecha acesso: isso entra depois de vermos o formato real dos eventos.
// URL para cadastrar na Wiven: https://oasismind.eu/api/wiven-webhook?k=<WIVEN_WEBHOOK_TOKEN>
import crypto from 'node:crypto';
import { env, db, json } from './_lib.js';

function igual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function GET() { return new Response('ok'); }

export async function POST(req) {
  const raw = (await req.text()).slice(0, 50000);
  let corpo = null;
  try { corpo = JSON.parse(raw); } catch { corpo = { _texto: raw.slice(0, 2000) }; }
  const token = env('WIVEN_WEBHOOK_TOKEN', '').trim();
  const k = new URL(req.url).searchParams.get('k') || '';
  const auth = !token ? 'token_nao_configurado' : (igual(k, token) ? 'token_ok' : 'token_invalido');
  const cab = {};
  for (const [n, v] of req.headers) if (/wiven|signature|secret|token|auth|webhook|event|content-type|user-agent/i.test(n) && !/^x-vercel/i.test(n)) cab[n] = /authorization|secret|token/i.test(n) ? `[${String(v).length} caracteres]` : v;
  const evento = corpo?.event || corpo?.type || corpo?.evento || corpo?.event_type || null;
  try {
    await db('webhook_events', { method: 'POST', body: [{ provider: 'wiven', event: evento ? String(evento).slice(0, 80) : null, ref: String(corpo?.id || corpo?.data?.id || '').slice(0, 80) || null, result: 'captura|' + auth, payload: corpo, headers: cab }] });
  } catch (e) { console.error('wiven captura', e.message); }
  return json({ ok: true });
}
