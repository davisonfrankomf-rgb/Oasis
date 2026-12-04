// Conteúdo fixo do app: perguntas guiadas, dicas científicas e linhas de apoio por país.
// Linhas de apoio verificadas em 04/12/2026 (CVV 188: cvv.org.br) — revisar a cada 6 meses.
window.OASIS_DATA = {
  // Perguntas para começar a escrever (uma por dia, em rotação; a pessoa pode trocar)
  journalPrompts: [
    'O que está ocupando mais espaço na sua cabeça agora?',
    'Com o que você está preocupado? Escreva tudo, até as coisas pequenas.',
    'O que você precisa fazer — e o que pode esperar?',
    'O que aconteceu hoje que não sai da sua cabeça?',
    'O que você está carregando que não é seu para carregar?',
    'Se o seu corpo pudesse falar agora, o que ele diria?',
    'O que você está evitando fazer — e por quê?',
    'O que deu certo hoje, mesmo que seja algo pequeno?',
    'O que deixaria o dia de amanhã um pouco mais fácil?',
    'Qual pensamento fica voltando? Escreva do jeito que ele vem.',
    'Do que você precisa mais agora: descanso, foco ou companhia?',
    'Quais são três coisas pelas quais você é grato hoje?',
    'Qual é a menor ação que tiraria você do lugar hoje?'
  ],

  // Base científica, mostrada no app (sem promessas clínicas)
  tips: [
    'Escrever sobre o que preocupa por alguns minutos por dia (escrita expressiva) está ligado a menos ruminação e menos estresse com o tempo.',
    'Colocar um sentimento em palavras está ligado a menos atividade no sistema de alarme do cérebro.',
    'Anotar as tarefas pendentes antes de uma pausa ou de dormir libera a memória e ajuda a desligar.',
    'Reparar em três coisas boas do dia é uma das formas mais estudadas de melhorar o humor.',
    'Uma expiração longa e lenta ativa a resposta de calma do corpo em poucas respirações.',
    'Fazer uma tarefa de cada vez, num bloco fixo de tempo, reduz o custo mental de ficar pulando de uma coisa para outra.',
    'Pausas curtas entre blocos de foco ajudam a proteger a energia e diminuem o risco de esgotamento.'
  ],

  // Palavras ignoradas na nuvem "O que tem ocupado sua cabeça"
  stopwords: 'a o e é de do da dos das em no na nos nas um uma uns umas para pra por com sem que se não nao mais muito muita mas como eu me mim meu minha meus minhas você voce vc ele ela eles elas nós nos isso isto esse essa este esta aquilo ao aos à às já ja só so também tambem estou está esta estava tô to ter tenho tem tinha ser foi era sou fazer fiz faz hoje ainda bem quando onde porque pq qual quais então entao lá la aqui ali sobre até ate depois antes cada tudo nada algo alguma algum vai vou ia dia coisa coisas acho sei sabe gente agora sempre nunca'.split(' '),

  // Linhas de apoio. emergency = número de emergência; lines = apoio emocional / crise.
  // Fonte geral para conferir: https://findahelpline.com
  // Linhas verificadas em 30/11/2026 (fontes oficiais ou das próprias organizações). "24/7" quando funcionam o dia todo.
  countries: {
    BR: { name: 'Brasil', emergency: '192', lines: [{ name: 'CVV – Centro de Valorização da Vida', phone: '188', hours: '24h, ligação gratuita' }] },
    PT: { name: 'Portugal', emergency: '112', lines: [{ name: 'Linha Nacional de Prevenção do Suicídio', phone: '1411', hours: '24h' }, { name: 'SNS 24 – aconselhamento psicológico (opção 4)', phone: '808 24 24 24', hours: '24h' }] },
    OTHER: { name: 'Outro país', emergency: '112', lines: [] }
  }
};
