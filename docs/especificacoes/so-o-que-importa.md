# Especificação — "Só o que importa" (resumo de notificações)

App: TDAH na Vida Real (Android/Capacitor, dados no aparelho, sem servidor)
Data: 15/12/2026
Origem: reel do Dr. Rafael Fabri sobre burnout do TDAH — cérebro como celular com
40 apps abertos em segundo plano drenando a bateria. Esta função fecha esses apps:
captura as notificações dos outros apps, filtra o ruído e mostra um resumo curto
do que importa, só quando o usuário abrir o app.

## 1. Princípio central: nunca virar cobrança

Regras invioláveis da função:

1. Nenhum push do app dizendo "você tem pendências", "resumo esperando" ou similar.
2. Nenhum badge, contador ou número vermelho em ícone ou aba.
3. Nenhum streak, meta diária ou histórico de "dias sem abrir".
4. O que não foi visto expira e some (ver seção 6). Nada acumula como dívida.
5. Se não há nada importante, a tela diz só isso, sem sugerir tarefa.
6. Abrir o resumo é sempre iniciativa do usuário. Silêncio é estado válido.

Se uma decisão de implementação conflitar com estas regras, as regras vencem.

## 2. Captura: acesso a notificações do Android

Mecanismo: `NotificationListenerService` (API oficial do Android).

- O usuário concede a permissão em Configurações > Apps > Acesso especial >
  Acesso a notificações. O app mostra uma tela curta explicando por quê e um
  botão que abre essa tela de configurações (intent
  `android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS`).
- Sem a permissão, a função fica desligada e o resto do app funciona igual.
- Cada notificação capturada guarda: app de origem (pacote), título, texto,
  horário, e se é de conversa (WhatsApp/Telegram etc. via `EXTRA_MESSAGES`
  quando disponível).
- Notificações do próprio TDAH na Vida Real são ignoradas (evitar loop).
- Notificações em andamento/persistentes (música tocando, download) são
  ignoradas: só entra o que é aviso pontual.

Limites conhecidos (não prometer além disso):

- Áudio do WhatsApp chega só como "mensagem de voz": o resumo mostra quem
  mandou, nunca o conteúdo.
- Alguns apps escondem o texto na notificação ("nova mensagem"): nesses casos
  entra só app + horário.
- O Android pode matar o serviço em aparelhos com economia de bateria
  agressiva; a tela da função mostra se a captura está ativa ou pausada,
  sem alarmar.

## 3. Parte nativa (plugin Capacitor)

A captura não é possível só com a parte web. É preciso um plugin Capacitor
com código Android:

- `NotificationListenerService` em Kotlin/Java dentro do projeto Android.
- Ponte para o JS: eventos de notificação nova + método para listar as
  capturadas desde um horário + método para verificar se a permissão está ativa.
- Armazenamento local simples (SQLite ou arquivo JSON no aparelho), fora do
  backup do Google Drive por padrão (notificação pode conter dado sensível;
  incluir no backup só se o usuário ligar explicitamente).

## 4. Classificação: o que importa

Três baldes, nesta ordem de prioridade:

1. **Pede ação** — alguém esperando resposta, código de verificação, cobrança
   vencendo, entrega na portaria, alerta de segurança.
2. **Tem prazo** — vencimento, agendamento, confirmação com data.
3. **Só informação** — promoção, like, notícia, status. Não aparece no resumo;
   fica arquivado e expira.

Como classificar, em duas camadas:

- **Regras locais primeiro** (sem IA, funciona offline): lista de apps sempre
  ignorados (configurável), palavras-chave de urgência/prazo (vencimento,
  código, entrega, confirmação, amanhã, hoje), remetentes marcados como
  importantes pelo usuário (ex.: Rita, escola da Bellinha).
- **IA opcional depois**: se o assistente do app estiver ativo (chave do
  usuário, Claude ou Gemini), ele refina a classificação e escreve o resumo
  em linguagem natural, agrupando por pessoa. Sem IA, o resumo é a lista
  agrupada das regras. A função nunca depende da IA para funcionar.

Aprendizado leve: quando o usuário arquiva um item como "não importa",
o app lembra app+remetente e rebaixa os próximos. Sem tela de configuração
complexa.

## 5. A tela do resumo

- Entrada discreta na tela inicial: "Só o que importa" — sem número, sem badge.
- No máximo **5 itens**. Se houver mais, os 5 mais importantes e uma linha
  neutra: "o resto foi arquivado". Sem botão de "ver tudo" empurrando culpa;
  arquivados ficam acessíveis numa tela separada, para quem quiser procurar.
- Agrupado por pessoa/app: "Rita — 3 mensagens, última às 14h02".
- Cada item tem no máximo 3 ações de um toque:
  - **Virar tarefa** — cria tarefa no formato que o app já usa (mesmo payload
    do share-link, imp conforme o balde).
  - **Arquivar** — some do resumo.
  - **Não importa** — arquiva e aprende a rebaixar esse remetente/app.
- Tocar no item abre o app de origem, quando possível.

## 6. Expiração (anti-dívida)

- Item "só informação": expira em 24h.
- Item "pede ação"/"tem prazo" não visto: expira em 72h ou no prazo citado,
  o que vier primeiro. Expirado, some do resumo sem aviso.
- Nada de "você perdeu 12 itens". Expirou, acabou.

## 7. Privacidade

- Tudo no aparelho. Nenhuma notificação sai do celular, exceto o texto
  enviado à IA quando o usuário já ativou o assistente com a própria chave —
  e nesse caso só os itens classificados como importantes, nunca o fluxo todo.
- Botão "apagar capturas" limpa tudo na hora.
- Fora do backup por padrão (seção 3).

## 8. Fases

**MVP (primeira entrega):**
1. Plugin nativo capturando e listando notificações.
2. Regras locais de classificação + lista de apps ignorados.
3. Tela de resumo com até 5 itens, agrupado, ações virar tarefa/arquivar.
4. Expiração automática.

**Depois, se o MVP provar valor:**
5. Refinamento com a IA do app e resumo em linguagem natural.
6. Aprendizado por arquivamento ("não importa").
7. Remetentes importantes configuráveis.

## 9. Critérios de aceite

1. Com a permissão concedida, notificações de WhatsApp, e-mail e banco
   aparecem classificadas no resumo; promoções não aparecem.
2. Nenhum push, badge ou contador é gerado pela função em nenhum cenário.
3. Item não visto some sozinho no prazo da seção 6.
4. Sem permissão ou sem IA, o app continua funcionando como hoje.
5. Desempenho medido com volume realista (um dia típico de notificações,
   dezenas — não milhares): abrir o resumo é instantâneo. Sem cache novo
   sem invalidação completa (lição do patch carryPlan rejeitado em 11/12).
6. Apagar capturas limpa o armazenamento local por completo.

## 10. Fora de escopo

- Responder mensagens por dentro do app.
- Transcrever áudios do WhatsApp.
- Qualquer sincronização com servidor ou nuvem.
- Cobranças, lembretes de abrir o resumo, gamificação.
