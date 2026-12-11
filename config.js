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

  // Preço mostrado na tela de assinatura (o valor cobrado é o da oferta na Wiven)
  precoMensal: 'R$ 29,90',

  // Links de checkout da Wiven por plano (campo mantém o nome antigo). Vazio = usa a Stripe (/api/checkout)
  caktoCheckout: {
    monthly: 'https://checkout.wiven.com.br/checkout/cmxibho3j0jz101occ2e7q8lp?offer=ERBL13C',
    semiannual: 'https://checkout.wiven.com.br/checkout/cmxibho3j0jz101occ2e7q8lp?offer=ST7HQ0R',
    annual: 'https://checkout.wiven.com.br/checkout/cmxibho3j0jz101occ2e7q8lp?offer=50YX4XQ'
  },
  // Onde quem assinou pela Wiven ou Cakto gerencia ou cancela a assinatura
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
