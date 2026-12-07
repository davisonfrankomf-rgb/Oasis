// Configuração do app Oasis Mind.
// Deixe supabaseUrl vazio para rodar em MODO DEMONSTRAÇÃO (tudo salvo só no aparelho, respostas da IA simuladas).
window.APP_CONFIG = {
  nome: 'Oasis Mind',
  dominio: 'app.oasismind.eu',

  // Supabase (Settings > API). Nunca coloque aqui a service_role key.
  supabaseUrl: 'https://cqbwfzzsnqwpzhkjiewg.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNxYndmenpzbnF3cHpoa2ppZXdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2MzI2NDcsImV4cCI6MjExMTIwODY0N30.qoV1YbB5BE0AGAWPSroQ0H3rvWOj-1KAoZfB5FrrkMU',

  // Notificações push (gere com: npx web-push generate-vapid-keys)
  vapidPublicKey: 'BD2J98SkD46TYbep5zwVvaFYFG1-YqP3lDyFpy4t25wTvltdG8WOSNs_RufEMS_fHUXqJlbTKsgf6CSZtyRRJ4I',

  // Preço mostrado na tela de assinatura (o valor cobrado é o da oferta na Cakto)
  precoMensal: 'R$ 29,90',

  // Links de checkout da Cakto por plano. Vazio = usa a Stripe (/api/checkout)
  caktoCheckout: {
    monthly: 'https://pay.cakto.com.br/7itrbht_1425441',
    semiannual: 'https://pay.cakto.com.br/a2s8pzo',
    annual: 'https://pay.cakto.com.br/yb6ocuv'
  },
  // Onde quem assinou pela Cakto gerencia ou cancela a assinatura
  caktoGerenciar: 'https://oasismind.eu/cancel',
  paginaVendas: 'https://oasismind.eu',

  // E-mail de suporte mostrado em Settings
  suporteEmail: 'support@oasismind.eu',

  // Idioma padrão e idiomas que já têm tradução completa em i18n.js
  idiomaPadrao: 'pt',
  idiomasAtivos: ['pt'],

  // Áudios guiados do SOS (assets/audio/*.mp3). Deixe false até subir os ficheiros.
  audioSOS: false
};
