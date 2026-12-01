// TEMPORÁRIO: lê estatísticas e diagnósticos do Pixel. Remover depois da checagem.
import { env, json } from './_lib.js';
export async function GET() {
  const px = env('META_PIXEL_ID', '1943132860146771'), tk = env('META_CAPI_TOKEN');
  const g = async p => { try { const r = await fetch(`https://graph.facebook.com/v22.0/${p}${p.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(tk)}`); return await r.json(); } catch (e) { return { error: e.message }; } };
  const since = Math.floor(Date.now() / 1000) - 3 * 86400;
  return json({
    info: await g(`${px}?fields=name,last_fired_time,is_unavailable,data_use_setting,first_party_cookie_status`),
    byEvent: await g(`${px}/stats?aggregation=event&start_time=${since}`),
    bySource: await g(`${px}/stats?aggregation=event_source&start_time=${since}`),
    matchKeys: await g(`${px}/stats?aggregation=event_total_counts&start_time=${since}`),
    diagnostics: await g(`${px}/da_checks`)
  });
}
