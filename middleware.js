// oasismind.eu (raiz) mostra a página de vendas; app.oasismind.eu e o resto seguem para o app.
export const config = { matcher: '/' };

export default function middleware(req) {
  const host = new URL(req.url).hostname;
  if (host === 'oasismind.eu') {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/vendas/index.html', req.url).toString() } });
  }
}
