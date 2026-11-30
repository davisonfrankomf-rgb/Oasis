// Devolve o país do visitante (a Vercel identifica pelo IP) para a página de vendas escolher o idioma.
// GET /api/geo -> { country: "DE" }
export function GET(req) {
  const country = (req.headers.get('x-vercel-ip-country') || '').toUpperCase();
  return new Response(JSON.stringify({ country }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
