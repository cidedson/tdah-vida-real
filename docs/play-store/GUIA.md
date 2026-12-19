# Guia: colocar o TDAH na Vida Real na Play Store

Conta pessoal (CPF), app público, grátis com desbloqueio único pago, "Só o que importa" mantido.

**Caminho mais longo:** o teste fechado de 14 dias com 12 testadores. Comece por ele assim que a conta for aprovada; o resto cabe dentro desses 14 dias.

| Fase | Quem | Tempo |
|---|---|---|
| 1. Conta de desenvolvedor | Cid | 20 min + 1 a 3 dias de verificação |
| 2. Criar o app e preencher os formulários | Cid (respostas abaixo) | 40 min |
| 3. Teste interno (só você) | Cid + Claude | 15 min |
| 4. Teste fechado com 12 pessoas | Cid | 14 dias seguidos |
| 5. Desbloqueio pago | Cid cria o produto, Claude programa | 30 min + 1 dia |
| 6. Pedir produção | Cid | 10 min + até 7 dias de análise |
| 7. Desligar o APK do GitHub | Claude | 5 min |

---

## 1. Conta de desenvolvedor

1. Entre em play.google.com/console/signup com a conta Google que vai ser a "dona" do app.
2. Escolha **Uso pessoal** e pague a taxa única de **US$ 25**.
3. Faça a verificação de identidade (documento com foto) e confirme o celular pelo app **Google Play Console**.
4. Escolha um **e-mail de contato** para o app. Ele fica público na loja e é para onde vão os reportes de resposta da IA. Mande esse e-mail para o Claude.

---

## 2. Criar o app

**Todos os apps › Criar app**

- Nome: `TDAH na Vida Real` · Idioma: Português (Brasil) · App · **Gratuito**
- Gratuito é o certo: o pagamento é dentro do app. Um app gratuito não pode virar "pago para baixar" depois, mas pode ter compras dentro dele.

### Conteúdo do app (Política › Conteúdo do app)

**Política de privacidade:** `https://cidedson.github.io/como-usar/privacidade.html`

**Acesso ao app:** "Todas ou algumas funcionalidades são restritas". Instruções para o revisor:
> Não há login. O assistente de IA usa a chave do próprio usuário (Google Gemini tem plano grátis em aistudio.google.com); sem chave, a tela mostra como obter uma. "Só o que importa" precisa que o usuário libere o acesso a notificações nas configurações do Android.

**Anúncios:** Não, o app não tem anúncios.

**Classificação do conteúdo:** categoria "Todos os outros tipos de apps". Responda Não para violência, sexo, linguagem, drogas, apostas e interação entre usuários. Responda Sim para compras digitais e, se perguntar, para conteúdo gerado por IA. Resultado esperado: **Livre**.

**Público-alvo:** só **18 anos ou mais**. Assim o app fica fora das regras do programa Famílias.

**Apps de notícias:** Não. **Apps governamentais:** Não. **Recursos financeiros:** nenhum.

**Apps de saúde:** marque **Gerenciamento de medicamentos e tratamentos** e **Controle de estresse, relaxamento e acuidade mental**. O app não é dispositivo médico (isso já está na descrição e no app).

**Segurança dos dados:**

| Pergunta | Resposta |
|---|---|
| Coleta ou compartilha dados? | Sim |
| Dados criptografados em trânsito? | Sim |
| Como pedir exclusão? | Pelo e-mail de contato (só os reportes de IA ficam com você; o resto apaga ao desinstalar) |

Tipos de dados (todos **coletados, não compartilhados, opcionais, finalidade: Funcionalidade do app**, porque só saem quando a pessoa usa o assistente de IA, com a chave dela):

- Mensagens: **Outras mensagens no app** (o que a pessoa escreve ao assistente)
- Fotos e vídeos: **Fotos** (só as que a pessoa manda ao assistente)
- Agenda: **Eventos da agenda** (o assistente vê a agenda do dia)
- Informações de saúde: **Informações de saúde** (lembretes de remédio no contexto do assistente)
- Atividade no app: **Outro conteúdo gerado pelo usuário** (tarefas e rotinas no contexto do assistente e o texto de uma resposta reportada); para o reporte, finalidade também **Desenvolvimento do app**

Não declare: notificações do "Só o que importa" (ficam só no celular), áudio do ditado (é o reconhecimento de voz do próprio Android), backup (vai para um arquivo que a pessoa escolhe).

**Permissões:** se o Play Console perguntar pelo alarme exato, a justificativa é: "Lembretes de remédio e fim do bloco de foco precisam tocar no minuto certo".

### Ficha da loja

Tudo em `docs/play-store/ficha.md` (textos) e nas imagens da mesma pasta.

---

## 3. Teste interno (só você, 15 min)

1. **Configuração › Integridade do app › Assinatura do app:** deixe o Google gerar e guardar a chave do app (Play App Signing). A chave que já assina o app no GitHub vira a **chave de upload**.
2. **Testar e lançar › Teste interno › Criar versão:** envie o arquivo `.aab` que o Claude manda (vem do build automático do GitHub).
3. Em **Testadores**, crie uma lista com o seu e-mail e abra o link de participação no celular.

**Atenção:** o app da Play é assinado pela chave do Google, então não instala por cima do APK do GitHub. Antes de trocar: Ajustes › Backup › Exportar, desinstale o app, instale pela Play e importe o backup.

Vantagem: instalado pela Play, o app não esbarra mais no bloqueio do Play Protect, não precisa de "Permitir configurações restritas" e atualiza sozinho.

---

## 4. Teste fechado: 12 pessoas por 14 dias

Regra do Google para conta pessoal nova: pelo menos **12 testadores inscritos sem parar nos últimos 14 dias** antes de pedir produção. Se cair para 11, a contagem recomeça.

1. **Testar e lançar › Teste fechado › Criar faixa** e envie o mesmo `.aab`.
2. Em **Testadores**, use uma lista de e-mails (ou um Grupo do Google). Cada pessoa precisa de conta Google no Android.
3. Mande o link de participação. Cada um toca em "Quero participar", instala pela Play e **mantém instalado** os 14 dias.
4. Chame 14 a 15 pessoas (sobra se alguém sair): família, amigos, colegas, grupos de TDAH.
5. O Google olha se o app foi usado de verdade. Peça para cada um abrir o app algumas vezes e mandar um comentário.

Atualizar o app durante o teste não zera a contagem.

---

## 5. Desbloqueio pago

1. **Configuração › Perfil de pagamentos:** crie com CPF e conta bancária.
2. **Configuração › Grupo de contas › Inscrever na taxa de 15%** (o Google fica com 15% até US$ 1 milhão por ano).
3. **Monetizar › Produtos › Produtos no app › Criar produto:** ID `completo`, tipo compra única, preço que você escolher.
4. **Configuração › Teste de licença:** adicione o seu e-mail e o de quem testa, para comprar sem cobrança.
5. Avise o Claude: ele programa a compra no app pelo Google Play Billing e manda a versão para o teste fechado.

Antes de programar, decida (ou aceite a sugestão):

- **Período livre:** 14 dias com tudo liberado.
- **Sempre grátis, mesmo sem pagar:** Hoje, prioridades, remédios e água com aviso, agenda e backup. Remédio nunca fica bloqueado.
- **Liberado pelo desbloqueio:** assistente de IA, Só o que importa, bloco de foco com sons e disco, hábitos, rotinas guiadas, Cuca e estilos.

Imposto: venda pela Play como pessoa física entra na sua declaração. Vale conferir com um contador como declarar.

---

## 6. Pedir produção

Depois dos 14 dias: **Painel › Solicitar acesso à produção**. O Google pergunta como foi o teste (quantas pessoas, o que mudou com o retorno delas). Depois, até 7 dias de análise.

---

## 7. Depois que estiver no ar

1. No GitHub: **Settings › Secrets and variables › Actions › Variables › New variable**, nome `GITHUB_APK`, valor `nao`. O build continua gerando o `.aab` para a loja e para de publicar o APK.
2. O Claude apaga os APKs antigos do Releases e troca os links de download do README e do tutorial pelo link da Play Store.

---

## O que já está pronto no código

- O build automático gera o `.aab` assinado (artefato `tdah-vida-real-aab` em cada execução do GitHub Actions).
- Instalado pela Play, o app não procura versão no GitHub nem mostra link de download.
- Botão **Reportar resposta** em cada resposta da IA, exigido pela política de IA da Google Play. Falta o e-mail de contato.
- Aviso completo antes de pedir acesso às notificações ("Só o que importa"), com link para a política de privacidade.
- `targetSdk 36`, que é o mínimo exigido hoje.
