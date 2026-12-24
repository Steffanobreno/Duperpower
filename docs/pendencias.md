# Pendências do Fino

Atualizado em 2026-11-21. Última publicação na master: 2026-11-30 (PR #9: relatórios contam o dinheiro no dia da visita). Antes: 2026-11-25 (PR #8: tela Pending, repetir com outro horário, Payment received, pets na visita), 2026-11-23 (PR #7: pedidos online que sumiam, escolher quem recebe no Send to all), 2026-11-22 (PR #6: Abandonados com 20 mensagens, Limpar recuperados, aviso de horário estimado, cópia do banco corrigida). Antes: 2026-11-21 (PR #5, sem tempo de deslocamento), 2026-11-21 (PR #4), 2026-11-20 (PR #3) e 2026-11-15 (a Onda 1, o modo de teste dos pagamentos, as correções jurídicas, o limite por tempo de carro e o botão de voltar). Marque com [x] o que for feito.

## 🆕 Para publicar: redesenho, etapa 1 (cores, fonte, botões e tela Today, 2026-12-23)

Só visual: nenhuma regra de agenda, preço, pagamento ou mensagem mudou. Sem migração de banco. Prints de antes e depois em `docs/redesign/`.

- **Cores, fonte (Instrument Sans) e botões** novos no app inteiro e também na página de agendamento dos clientes, que usa as mesmas peças. As outras telas mantêm o layout.
- **Today:** mapa com a rota e as paradas numeradas em cima; embaixo, a próxima parada com um botão grande, e "Later today". Tocar na data abre a semana e o mês. "Map" abre o mapa grande com os cartões.
- Se o mapa não carregar, ele some e a lista funciona sozinha.
- Botão que muda o status mostra "Saving…" até o servidor responder.
- Valor de cada visita na lista: só para quem tem permissão de ver relatórios.
- Já inclui o PR #18 (publicado em 2026-12-24), com as cores novas nas telas dele. O destaque dourado de Reports e Marketing fica para a etapa dessas telas.
- Teste novo: `tests/e2e/today-panel.mjs`. O `booking.mjs` parava em "Sign agreement" porque o teste desenhava a assinatura atrás do rodapé: era o teste, não o app. Corrigido.

O que precisa de você:
- [x] **Netlify:** Deploy Previews e Branch deploys desligados (confirmado pelo dono). Não religar enquanto as prévias usarem o banco de produção. Elas usam o banco de produção: abrem com clientes reais, e um PR com migração mudaria o banco antes da publicação.
- [ ] **Google Maps:** com a chave do navegador ligada (`NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`), cada abertura da Today passa a carregar um mapa do Google. Conferir o uso no Google Cloud na primeira semana.

Como desfazer: no PR, botão **Revert** e publicar de novo. O layout anterior é o commit `b5a8cb7` da master.

Próximas etapas, uma por vez: Calendar, Clients, Visit, Reports.

## 🆕 Para publicar (PR #17): correções do app do dono (dossiê "Fino owner app", 2026-12-23)

- **Hoje** abre na próxima parada (hora, situação, botão principal), com as outras paradas em lista logo abaixo. O mapa é uma aba. Faturamento e ocupação ficam depois das paradas. Uma visita que passou da hora sem ser fechada mostra "Mark done".
- **Calendário:** Dia, Semana, Mês e Agenda contam a mesma coisa (agendamentos), e os cães aparecem à parte. Antes, Semana e Mês mostravam cães sem dizer. Abrir um dia mantém o groomer escolhido.
- **Pedidos:** abas Waiting e History (aceitos, recusados, busca, data da decisão). Pedidos respondidos antes desta versão aparecem sem a data. Aceitar duas vezes ao mesmo tempo conta uma vez.
- **Ficha de cuidados do pet**, só leitura, aberta pela visita e pelo cliente. Editar fica atrás de "Edit pet".
- **Quem pede pela primeira vez** só entra em Clientes quando o pedido é aceito (ou quando você agenda ou adiciona a pessoa). Clientes que já estavam na lista não mudam.
- **Horários:** a página online segue Ajustes → Working hours. A tela agora diz isso.
- Banco: migração `0062` (roda sozinha no deploy).
- Testes novos: `today-stops`, `calendar-counts`, `requests-history`, `booking-hours` e `tests/booking-hours.mts`.
- [ ] **Ajustes → Working hours:** conferir o sábado (o site diz 9h às 17h; no app estava 7h às 19h em 2026-12-23).

## 🆕 Publicado em 2026-11-20 e 2026-11-21

**PR #3 (2026-11-20): agendamento no celular, isolamento entre empresas e cópia semanal**
- O botão "Submit booking request" sempre responde no celular. Sem o contrato assinado, abre o contrato com o aviso "Please sign the service agreement first". O contrato fica por cima de tudo, e um toque nunca se perde.
- O banco recusa qualquer ligação entre dados de duas empresas diferentes (15 travas).
- Cópia semanal do banco, testada e criptografada, aos domingos (GitHub Actions → backup). Os segredos `BACKUP_DATABASE_URL` e `BACKUP_PASSPHRASE` já estão no GitHub.

**PR #4 (2026-11-21): Abandonados → "Send to all", e tamanhos das raças grandes**
- Na tela **Abandonados**, o botão **Send to all** manda uma mensagem para todos que começaram a agendar e não terminaram (últimos 30 dias, sem agendamento depois). Há dois textos prontos e editáveis: "Finish your booking" e **"Sorry, it's fixed"** (o problema no último passo foi corrigido, com o link para terminar). Os e-mails saem na hora. Os SMS ficam numa fila, um toque em cada. Todos ficam marcados como contatados.
- No agendamento, raças grandes (doodles, retrievers, pastores…) veem Large e X-Large primeiro. Os tamanhos menores continuam disponíveis, e todo cliente lê que o tamanho é conferido na visita e o preço ajustado.

O que precisa de você:
- [ ] **Netlify → Deploys:** confirmar que o deploy do `909c681` (PR #4) terminou **verde**.
- [ ] **Abandonados → Send to all:** escolher "Sorry, it's fixed", conferir o texto e mandar para quem não conseguiu terminar o agendamento.
- [ ] Abrir o agendamento online com uma raça grande (ex.: Goldendoodle) e ver Large/X-Large primeiro.

## 🆕 Publicado em 2026-11-21 (PR #5): sem tempo de deslocamento entre visitas

Problema relatado: cada cliente leva 2 a 3 horas, e o sistema guardava 45 minutos de deslocamento antes **e** depois de cada visita. Um buraco de 2 horas entre duas visitas precisava de 2h45, e o cliente não conseguia agendar.
- O agendamento online não soma mais tempo de deslocamento: uma visita pode começar no minuto em que a anterior termina. Um buraco de 2h aceita uma visita de 2h.
- Saiu de Ajustes → Agendamento online o campo **"Driving time between visits"**. Ao salvar os Ajustes, o valor antigo vira 0.
- **Continua valendo** o limite **"Minutos máximos de carro entre clientes"** (padrão 35): ele não soma tempo, só não oferece um horário colado em uma visita longe demais.
- Teste novo: `tests/e2e/no-travel-buffer.mjs` (com 45 min ainda guardados no banco, um banho de 2h aparece às 11:00 entre visitas de 9–11 e 13–15). Passaram também: booking, booking-phone, booking-groomer, booking-sizes, drive-limit, online-booking-settings, settings-basic, typecheck e lint.
- [ ] **Netlify → Deploys:** confirmar que o deploy do PR #5 terminou **verde**.
- [ ] Abrir o agendamento online num dia com duas visitas separadas por 2h e ver o horário do meio aparecer.

## 🆕 Publicado em 2026-11-22 (PR #6): Abandonados com 20 mensagens e "Limpar recuperados", aviso de horário estimado, cópia do banco corrigida

Design: `docs/superpowers/specs/2026-11-21-abandonados-modelos-e-limpar-design.md`. Tudo grátis, sem IA.
- **Menu de mensagens no "Send to all"** (abre e fecha, com a seta). As opções:
  - **"Aleatória"**: cada pessoa recebe uma das 20, sem repetir no mesmo envio;
  - a sua "Finish booking";
  - "Sorry, it's fixed";
  - **20 mensagens prontas**, em inglês, com o nome do cliente, do pet e o link.

  Escolher uma coloca o texto na caixa, onde ainda dá para editar.
- **"Clear recovered (N)"** na tela Abandonados: tira da lista quem já agendou, e fica só quem falta recuperar. Os números do topo (Recuperados e Faturamento recuperado) continuam contando.
- Banco: migração `0059` (coluna nova `cleared_at`; roda sozinha no deploy).
- Testes: `abandoned-send-all.mjs` (menu, aleatória, limpar), `abandoned.mjs`, i18n-check, typecheck e lint passaram. Traduções nos 19 idiomas.
- **A "Aleatória" vem marcada** quando a tela "Send to all" abre (pedido de 2026-11-22).

**Junto nesta publicação: aviso de horário estimado (2026-11-22).** As mensagens que o cliente recebe logo depois de agendar ("booked" e "request_received", SMS e e-mail) ganham uma frase no fim:
- **com janela de chegada:** "Please note: the time above is an arrival window, not an exact time. It's an estimate: we'll get to you within that window, since the visits before yours can run shorter or longer.";
- **sem janela:** "Please note: the time is an estimate, since the visits before yours can run shorter or longer.".

Vale para todos os negócios, sem mexer no texto que você editou nos Ajustes. Se o seu texto já falar em "arrival window" ou "estimate", a frase não é repetida. Testes: `tests/arrival-note.test.mjs` e `online-booking-settings.mjs`.
**Junto nesta publicação: cópia semanal do banco corrigida (2026-11-22).** A primeira cópia de domingo falhou: o banco no Neon é PostgreSQL 18.7, e a cópia usava a ferramenta da versão 17, que recusa um banco mais novo. Agora a cópia lê a versão do banco e usa a mesma. Testada a partir do branch: verde, com o arquivo `fino-backup-2026-11-22` guardado. A restauração de teste contou 2 negócios, 411 clientes, 289 visitas e 58 migrações. O domingo usa o arquivo do `master`, então a correção só vale depois de publicar.
- [ ] **Netlify → Deploys:** confirmar que o deploy do PR #6 terminou **verde** (a migração 0059 roda no build).
- [ ] Abandonados → **Send to all**: a Aleatória vem marcada; mandar e conferir que cada cliente recebeu um texto.
- [ ] Abandonados → **Clear recovered**: tocar e ver que sobram só os não recuperados.
- [ ] Agendar uma visita de teste e ver o aviso de "arrival window" no fim da mensagem.
- [ ] **Domingo:** a cópia automática (GitHub → Actions → backup) deve ficar verde.

## 🆕 Publicado em 2026-11-23 (PR #7): pedidos online que sumiam
**O que aconteceu:** uma cliente viu "Yay! Your booking request was sent". O pedido não chegou e depois apareceu em Abandonados.

**Causa:** a página de agendamento tinha um campo escondido "Website", uma armadilha para robôs. Quando ele vinha preenchido, o servidor respondia "ok" **sem gravar nada**. O preenchimento automático do navegador pode completar esse campo sem a pessoa ver.

**Correção:**
- A armadilha saiu da página e do servidor.
- A tela de sucesso só aparece depois que o pedido está gravado.
- Contra robôs continuam valendo: 15 tentativas por hora por aparelho, 3 pedidos por dia por telefone, telefone válido, CEP na área atendida, horário livre e contrato assinado.
- Teste novo: `tests/e2e/booking-autofill.mjs`. Falhava antes e passa agora.

**Para conferir:**
- [ ] Em Abandonados, procure outras pessoas que parecem ter chegado ao fim do agendamento: podem ter sido vítimas do mesmo problema. Mande "Sorry, it's fixed" só para elas.

## 🆕 Publicado em 2026-11-23 (PR #7): escolher quem recebe no "Send to all"
- Na tela "Send to all", a lista das pessoas aparece com uma caixinha para cada uma. Todas vêm marcadas; desmarque quem não deve receber.
- Os botões **Select all** e **Clear** marcam e desmarcam todos. O botão de envio mostra quantos vão receber ("Send to 2").
- Cada pessoa mostra o pet e se recebe "email and text" ou só "text".
- O servidor só manda para quem foi marcado e ainda pode receber (não agendou depois, últimos 30 dias).
- Teste: `abandoned-send-all.mjs` (desmarcar uma pessoa e mandar para as outras duas). Typecheck, lint e i18n-check passaram. Traduções nos 19 idiomas.
- [ ] **Netlify → Deploys:** confirmar que o deploy do PR #7 terminou **verde**.
- [ ] Fazer um agendamento de teste pelo site e ver o pedido chegar em Pedidos.

## 🆕 Publicado em 2026-11-25 (PR #8): tela "Pending"
Design: `docs/superpowers/specs/2026-11-23-pendencias-de-fechamento-design.md`.
- **Menu → Pending**, com o número de pendências. Na tela Hoje aparece o cartão "N visits to close or collect ›".
- **Day / Week / Month**, com setas ‹ › entre períodos. Abre na semana atual (de segunda a domingo).
- **To close:** a visita já passou e não foi marcada como concluída. O botão **Mark done** conclui e abre o checkout.
- **To collect:** a visita está concluída e sem pagamento. O botão **Take payment** abre o checkout.
- Cada grupo mostra a quantidade e o valor. Se houver pendências antes do período, aparece "N more before this. Go to the oldest ›".
- **Conta a partir do primeiro pagamento fechado no app**, para que as visitas do app antigo não apareçam como falsas pendências.
- Precisa da permissão de pagamentos.
- Teste: `tests/e2e/pending.mjs`. A tela também entrou na checagem de acessibilidade (`a11y.mjs`), sem problemas novos. Typecheck, lint e i18n-check passaram; traduções nos 19 idiomas.
- **Teste completo antes de publicar (2026-11-23):**
  - Bateria inteira, cada teste isolado num banco recém-criado logo depois do `slice`: **55 passaram**.
  - **8 falharam do mesmo jeito no código de antes desta leva (`673253c`)**, então são problemas antigos ou do ambiente: app-open, edit-services, offline, remove-client, security, settings-basic, today-map, worldwide.
  - **Não rodaram**, porque precisam de servidores falsos que não estão no repositório: billing, discounts, email-provider, google-maps, marketing, nearby, team-backup, repeat.
  - Testes unitários, i18n-check, lint e typecheck passaram, e o build de produção também.
  - No modo de produção (`next start`), pending, booking-autofill, abandoned-send-all, abandoned, no-travel-buffer e online-booking-settings passaram.
- [ ] Conferir no ar: Pending no menu, com o número; o cartão na tela Hoje.

## 🆕 Publicado em 2026-11-25 (PR #8): repetir com outro horário, tela "Payment received", pets na visita
Design: `docs/superpowers/specs/2026-11-24-repetir-pagamento-pets-design.md`.
- **Repeat:** novo campo **Time for the next visits**. As próximas visitas da série ficam nesse horário; esta visita mantém o dela.
- **Payment received:** depois de pagar por inteiro, abre uma tela com ✓, o valor, a gorjeta, os botões **Book next visit**, **Client history**, **See receipt**, **Back to Today** e **Edit order**, e o envio do recibo.
- **Seta ←** nessa tela: vai para **Today**, não volta ao checkout.
- **Pets na visita:**
  - Tocar no pet abre o perfil dele, onde dá para mudar o nome e marcar "passed away".
  - **Remove {pet} from this visit** aparece quando a visita tem 2 ou mais pets.
  - **Passed away:** o pet sai das visitas futuras que têm outros pets. As visitas em que ele é o único pet aparecem para cancelar. Nenhuma mensagem é enviada ao cliente.
- Testes: `repeat-time.mjs`, `paid-screen.mjs`, `visit-pets.mjs`. Traduções nos 19 idiomas.
- **Teste completo (2026-11-25):**
  - Bateria inteira, cada teste isolado: todos passaram, menos 7 que falham do mesmo jeito no código que está no ar: app-open, offline, remove-client, security, today-map, worldwide e message-settings. O message-settings depende da data: marca uma visita "daqui a 5 dias" e esbarra num aviso.
  - Os testes de e-mail falharam na primeira rodada porque o receptor de e-mail local tinha parado. Com ele de pé, passaram.
  - O build de produção passou. No modo de produção (`next start`), passaram: repeat-time, paid-screen, visit-pets, pending, booking-autofill, finish-order, receipts e fixes.
- [ ] **Netlify → Deploys:** confirmar que o deploy do PR #8 terminou **verde**.
- [ ] Receber um pagamento e ver a tela "Payment received"; a seta ← leva para Today.
- [ ] Abrir Pending (menu) e conferir as pendências da semana.

## 🆕 Publicado em 2026-11-30 (PR #9): relatórios contam o dinheiro no dia da visita
- **Problema:** ao fechar visitas antigas (por exemplo, pela tela Pending), o pagamento entrava no dia em que foi registrado. A terça mostrava $3.005 recebidos com só $943 de visitas, misturando clientes da semana anterior, e a quinta mostrava $803 sem nenhuma visita.
- **Agora:** o pagamento conta no **dia da visita**, mesmo quando é pago depois. Vale para:
  - Collected, gorjetas, formas de pagamento, a tabela por dia/semana/mês e o Top clients;
  - o PDF/Excel exportado;
  - o painel de indicadores;
  - as gorjetas da folha de pagamento.

  Um pagamento sem visita, como um recibo avulso, continua no dia em que foi registrado.
- Teste novo: `reports-by-visit.mjs`. O `slice.mjs` foi ajustado para a regra nova.
- **Teste completo (2026-11-26):**
  - Bateria isolada: 59 passaram. Falham do mesmo jeito que antes: app-open, offline, remove-client, security, today-map e worldwide.
  - `finish-direct` falhava porque marca "daqui a 3 dias", o que hoje cai num domingo e abre o "Book anyway". O teste agora responde a esse aviso.
  - `abandoned-send-all` estava instável: conferia a tela antes de ela terminar de aparecer. Agora espera.
  - O build de produção passou. No modo de produção, passaram: reports-by-visit, report-export, kpis, paid-screen e pending.
- [ ] **Netlify → Deploys:** confirmar que o deploy do PR #9 terminou **verde**.
- [ ] Abrir Reports em 24/11: só os valores e as gorjetas das visitas daquele dia.

## 🆕 Publicado em 2026-12-05: painel de relatórios, despesas, ler recibo com IA e mais
- **Tela Hoje, modo mapa:** a lista "Cancelled or no-show" ficava 84 px por cima dos cartões das visitas. Agora fica embaixo. Teste: `today-map.mjs`, com uma visita cancelada no dia.
- **Chave para deixar o banco mais rápido: `DB_PREPARE`.** Sem a variável, nada muda. Teste: `tests/db-config.test.mjs`.
- **Hoje abre no atendimento da hora:** no dia de hoje, o mapa e os cartões abrem na primeira visita ainda não concluída. Exemplo: o cliente das 13h concluído às 15h, a tela abre no das 15h. Com tudo concluído, abre na última; nos outros dias, na primeira. Teste: `today-focus.mjs`.
- **Endereço do agendamento:**
  - Quando você muda o endereço no perfil do cliente, as próximas visitas que ainda iam para a rua antiga, ou que não tinham endereço, passam para o novo. Isso vale também para as agendadas online.
  - Visitas passadas, e visitas cujo endereço você trocou à mão para outro lugar, não mudam.
  - Na visita, **"Change address"** muda o endereço só daquela visita.
  - Teste: `visit-address.mjs`.
- **E-mails:** quando o cliente responde um e-mail (recibo, lembrete, boletim, marketing), a resposta vai para o **e-mail da empresa em Ajustes**. Sem e-mail lá, continua como antes. O FAQ da landing e a Privacidade dizem isso (data da Privacidade e dos Termos: `2026-12-04`). Teste: `receipts.mjs`.
- **Barra A–Z da lista de clientes:** letras de 24 px quando a tela cabe. Teste: `a11y.mjs`, que agora mostra a barra.
- **Imagens mais leves:** o logo e a foto da van em WebP (84 → 25 KB e 66 → 42 KB). O agendamento e o boletim carregam mais rápido.
- **Painel de relatórios novo (Finance & reports):**
  - Início limpo: períodos (hoje, esta semana, semana passada, retrasada, 15 dias, próxima semana, próximos 15 dias, mês, 30 dias, ano), um cartão grande com o recebido, a comparação com o período anterior, a **meta do mês** (anel) e a **projeção do mês**, e uma grade de números.
  - Cada número abre a sua página: faturamento (8 semanas, 12 meses, este ano × ano passado, e os detalhes antigos em "More details"), ticket médio (menor e maior valor), gorjetas (melhores clientes), formas de pagamento, serviços, clientes (novos, recorrentes, fiéis; quem parou de vir), de onde vêm (funil: abriram a página → começaram → agendaram), regiões e CEPs, cães (porte e raças), agendamentos (com os blocos "This month so far" que ficavam no início) e despesas e lucro.
  - Gráficos de rosca clicáveis: tocar numa fatia lista o que está nela.
  - Teste: `reports-dashboard.mjs`.
- **Despesas** (menu → Expenses, ou "Add expense" nos relatórios): combustível, seguro, manutenção do veículo, materiais, telefone e software, outros (as categorias se mudam em Ajustes). Foto ou PDF da nota (até 2,5 MB), **repetição mensal** (o app cria a cópia de cada mês sozinho), lucro e margem nos relatórios, no PDF e no Excel. Teste: `expenses.mjs`.
- **Ler recibo com IA (opcional):** o botão "Read receipt" só aparece se a chave `ANTHROPIC_API_KEY` estiver no Netlify (a mesma do assistente de ajuda). Ele preenche valor, dia, quem recebeu e categoria; **nada é salvo** até você tocar em "Save expense". Teste: `receipt-reader.mjs`.
- **Últimos ajustes da revisão (2026-12-05):**
  - As visitas à página de agendamento não contam quando é você (logado) olhando, nem quando o app só atualiza a tela.
  - O período anterior segue os meses do calendário (ex.: novembro inteiro compara com outubro inteiro), e períodos personalizados vão até 5 anos.
  - A meta da semana é a meta do mês proporcional a 7 dias.
  - Uma categoria sua chamada "other" não se mistura mais com a fatia "Outros" do gráfico.
  - A foto ou o PDF da nota abre em modo isolado (mais seguro).
- [ ] **Depois de publicar, para testar a velocidade (5 minutos):**
  1. Netlify → Site configuration → Environment variables → Add a variable: `DB_PREPARE` = `1`.
  2. Deploys → Trigger deploy → Deploy site (15 créditos).
  3. Use o app: Hoje, um cliente, uma visita. Deve abrir um pouco mais rápido.
  4. Se algo der erro ("Something went wrong" ou telas que não carregam), apague a variável e faça outro deploy. Volta a ser como antes.

## 🆕 Publicado em 2026-12-03: visual novo (#14), volta para Hoje (opção C) e pente fino nos formulários
- **Visual (#14), aprovado pelo dono:**
  - botões sólidos, sem degradê nem borda dourada;
  - sem emojis nas telas nem nas mensagens padrão aos clientes (as mensagens que o dono salvou não mudam);
  - textos mais diretos;
  - cerca de 20 botões feitos à mão agora usam o estilo único.
- **Volta para Hoje (opção C):**
  - Marcar visita, remarcar, repetir, lista de espera e bloquear horário vão direto para Hoje, com aviso ("Visit booked"…).
  - Editar cliente, pet e serviços mostra o resultado com o botão "Done", que leva para Hoje.
  - Um Repeat com dias que não deu para marcar continua na tela, mostrando quais faltaram.
- **Pente fino:**
  - botões e campos com 44 px, o tamanho de dedo recomendado pela Apple, incluindo as setas ← do cabeçalho;
  - o campo que recebe o foco não fica atrás da barra de baixo;
  - corrigido um erro na tela de Ajustes da empresa (moeda repetida);
  - Ajustes → Mensagens e Agendamento online carregam mais rápido;
  - teste permanente `forms-audit`, que cobre 19 telas.
- **Ajustes na junção:**
  - A barra A–Z da lista de clientes ficou de fora da regra dos 44 px, senão as letras passariam da tela.
  - Testes atualizados para os textos sem emoji (vaccines, visit-pets, report-export) e para a volta para Hoje (slice, _visit).
- **Teste completo:**
  - Bateria isolada: todos passaram (app-open e offline em produção; remove-client depois do booking).
  - Build de produção ok. Em produção passaram: app-open, offline, back-after-tasks, breed-field, paid-screen, look, forms-audit e reports-by-visit.
- [ ] **Netlify → Deploys:** confirmar que o deploy terminou **verde**.
- [ ] No iPhone: marcar uma visita (vai para Hoje com aviso), editar um pet (lista de raças), fechar e reabrir o app (abre rápido).

## 🆕 Publicado em 2026-12-03: app mais rápido e sem voltar para formulários (#10: #11, #12 e #13) (2026-12-03)
Especificação: issue #10 no GitHub, dividida em #11, #12, #13 e #14. Três agentes trabalharam em paralelo; o visual (#14) vem depois.
- **#11 Voltar depois de terminar uma tarefa:** depois de salvar um cliente ou um pet, marcar uma visita, editar serviços, remarcar, repetir, salvar ajustes ou pôr na lista de espera, a ← e o voltar do celular levam para onde a tarefa começou, nunca para o formulário já salvo. A visita recém-marcada e o resultado do Repeat ganham "Back to Today".
- **#12 Raça em todo lugar:** a lista de raças aparece no iPhone ao editar o pet, ao adicionar um pet e no cliente novo, e o agendamento online usa o mesmo campo. Basta parte do nome. As raças da empresa aparecem primeiro, e qualquer texto pode ser salvo. O cliente novo também passou a salvar a raça.
- **#13 Abrir o app na hora:**
  - Espera de 1,2 s pela rede, em vez de 4 s.
  - A cópia salva aparece só com rede lenta ou sem rede, marcada com o horário e utilizável, e é trocada pela tela ao vivo sem recarregar.
  - A tela Hoje faz menos idas ao banco (cerca de 520 ms → 145 ms no teste).
  - O código das visitas salvas para o modo sem internet agora é guardado de fato; antes, um erro impedia isso.
- **Ajustes na junção:**
  - A troca da cópia salva pela tela ao vivo às vezes não acontecia: a marca de "cópia salva" se perdia quando o código rodava de novo. Agora fica guardada.
  - Se a busca da tela ao vivo falha uma vez com o celular online, o app tenta de novo depois de 3 s, em vez de ficar na cópia salva.
  - O retransmissor do teste `offline` embaralhava e cortava respostas atrasadas. Corrigido: o teste passou 5 vezes seguidas.
  - O teste `breed-field` agora espera o histórico assentar depois de salvar.
- **Testes:**
  - Bateria isolada na junção: 65 passaram. app-open, offline e remove-client passaram rodados do jeito certo (produção, ou depois do booking).
  - Build de produção ok. Em produção passaram: offline (5×), app-open, back-after-tasks, breed-field, paid-screen, pending e today-map.
- [ ] Dizer **"pode publicar"**, ou esperar o visual (#14) para publicar tudo junto.

## 🆕 Publicado em 2026-12-03: código de embutir o agendamento no site
- O agendamento ficava cortado embaixo dentro do woofersdogspa.com. Resolvido no próprio site, pelo Lovable: o quadro ocupa a tela abaixo do menu e nada fica fixo no pé da tela. O dono testou no celular e funcionou.
- Em **Ajustes → Agendamento online**, o código "Or embed it inside a page of your site" passou a usar esse formato:
  - `?embed=1`, que tira o cabeçalho e o rodapé do app. Antes faltava;
  - altura da tela menos o menu, `calc(100dvh - 80px)`, com rolagem dentro, no lugar dos 1400 px fixos;
  - um aviso para trocar 80px pela altura do menu do site e não deixar nada fixo no pé da tela.
- Conferido numa página que imita o site, em tamanho de iPhone: o botão "Continue" e a janela de horários ficam inteiros na tela.
- Teste: `online-booking-settings.mjs` confere o código novo. Tradução nos 19 idiomas.
- [ ] Sai na próxima publicação. O site da Woofers já está certo e não depende dela.

## Cliente que viu "not taking online requests" (2026-11-25)
- A varredura recriou o caso (cliente antigo, Oakland 94611, Baloo X-Large, Bath X-Large + De-shedding, contrato não assinado): o app novo reconhece, mostra horários e grava o pedido. O texto citado não existe no app novo; o mais provável é um link antigo do MoeGo.
- [ ] Ver em Abandonados se há cartão dele (sem cartão = nunca entrou na nossa página).
- [ ] Perfil da Woofers no Google: o botão de agendar deve apontar para o link de Ajustes → Agendamento online, não para o MoeGo.
- [ ] Site: todos os "Book Now" com esse mesmo link.

**Os 6 testes antigos que falhavam (investigados em 2026-11-30): nenhum era defeito do app.**
- `security`: aqui o Stripe não está configurado, então o servidor recusa o aviso falso com 503 em vez de 400. Os dois recusam, e o teste agora aceita os dois.
- `app-open` e `offline`: precisam do build de produção. No modo de desenvolvimento, o servidor não pré-carrega as abas e bloqueia o retransmissor do teste. No build de produção, os dois passam.
- `remove-client`: precisa rodar depois do `booking.mjs`, como o cabeçalho dele pede. Assim passa.
- `today-map`: sem chave do Google, as visitas do teste não tinham coordenadas e o mapa ficava sem pinos. O teste agora grava coordenadas, e o pino certo acende ao trocar de cartão.
- `worldwide`: procurava o campo "Max km between a day's stops", que virou minutos de carro em 14/11. Agora usa "Service area (km from home)".
- O jeito certo de rodar cada teste está no README (seção Run locally).

Testes que falham também no código do `master`, sem esta mudança (falha do ambiente de teste ou antiga; não mexidos):
- [x] (2026-12-04: passa rodando isolado depois do slice) `calendar-pick.mjs`: "no dot for the day with Maria's visit".
- [x] (2026-12-04: passa rodando isolado depois do slice) `fill-gap.mjs`: "Lou (San Lorenzo) fits the gap and should not be marked".
- [x] (2026-12-04: passam em banco zerado, como o README explica) `booking.mjs` e `confirmation.mjs` num banco de teste já usado: esperam "Turn automatic messages on" e uma navegação. Falham igual sem as mudanças de 2026-11-22; precisam de banco zerado.

## ⭐ Roteiro do dono, passo a passo (faça na ordem, quando puder)

**Passo 1: agora, leva uns 15 minutos**
1. [ ] **Netlify** (app.netlify.com → site woofersdogspa → Deploys): confirme que o último deploy terminou **verde**.
2. [ ] **Netlify → Site configuration → Environment variables → Add a variable**. Crie estas:
   - `ADMIN_EMAILS` = o seu e-mail;
   - `SUPPORT_EMAIL` = um e-mail de suporte; por enquanto pode ser um Gmail criado só para o Fino;
   - `CRON_SECRET` = um texto aleatório de 40 letras e números, gerado num gerador de senhas. Guarde esse texto e não mande para ninguém;
   - `APP_URL` = `https://woofersdogspa.netlify.app`. Troque quando tiver o domínio.

   Depois clique em **Deploys → Trigger deploy → Deploy site**. Os Termos e a Privacidade só mostram o e-mail de suporte depois de um novo deploy.
3. [ ] **GitHub → Steffanobreno/Duperpower → Settings → Secrets and variables → Actions → New repository secret.** Crie estes:
   - `APP_URL`, com o mesmo valor do Netlify;
   - `CRON_SECRET`, com **o mesmo texto** do Netlify.

   Teste em **Actions → messages → Run workflow**. Deve ficar verde. Se ficar vermelho, o `CRON_SECRET` está diferente nos dois lugares.
4. [ ] **Em Ajustes → Agendamento online,** confira o campo **"Minutos máximos de carro entre clientes"**. O padrão é 35. É uma estimativa sem trânsito, feita pela distância entre os CEPs.
5. [ ] **Pedidos pendentes:** abra Pedidos. Os cartões longe demais mostram "~N min de carro". O da Carla Newell (Piedmont) deve aparecer com o aviso. Recuse ou remarque.
6. [ ] **Clientes sem CEP:** visitas sem CEP mostram "Sem CEP: o agendamento online fica fechado perto desta visita". Para resolver, coloque o CEP no endereço do cliente.
6b. [ ] **Cópia semanal do banco (5 minutos):**
   1. Neon → projeto Fino → branch principal → **Connect** → desligue **Connection pooling** → copie a conexão (o endereço **não** pode ter `-pooler`). Não cole no chat.
   2. Num gerador de senhas, crie uma senha longa (40+ letras e números). Guarde no gerenciador de senhas: sem ela a cópia não abre.
   3. GitHub → Duperpower → **Settings → Secrets and variables → Actions → New repository secret**: crie `BACKUP_DATABASE_URL` (a conexão do item 1) e `BACKUP_PASSPHRASE` (a senha do item 2).
   4. **Actions → backup → Run workflow.** Deve ficar verde em uns 2 minutos; dentro, em **Artifacts**, aparece `fino-backup-<data>`. Depois disso roda sozinho todo domingo.
   5. Neon → **Settings → History retention**: anote quantos dias o plano guarda.

**Passo 2: abrir a empresa**
7. [ ] Leve ao contador as perguntas da seção "Perguntas para o advogado e o contador", mais abaixo. A principal é LLC americana ou empresa brasileira.
8. [ ] Abra a empresa e crie um e-mail no domínio, por exemplo suporte@finogroom.com.
9. [ ] Compre o domínio **finogroom.com**. Troque `APP_URL` no Netlify e no GitHub.

**Passo 3: com a empresa aberta**
10. [ ] Mande ao Claude o nome jurídico, o endereço, o foro, o encarregado de dados e o e-mail de suporte. Ele preenche `src/lib/legal.ts`. Hoje os Termos mostram [NOME DA EMPRESA], [ENDEREÇO], [FORO E LEI APLICÁVEL] e [ENCARREGADO / DPO].
11. [ ] Crie a conta no Stripe em nome da empresa. Mande primeiro as **chaves de teste**, para rodar os testes de cobrança. Depois:
    - coloque `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` no Netlify;
    - crie o webhook, com os eventos descritos em "Configurações suas", logo abaixo.

    **Não** coloque `FAKE_PAYMENTS=1` no site no ar.
12. [ ] Peça a um advogado para revisar os Termos e a Privacidade. O relatório jurídico e as perguntas estão nesta página.
13. [ ] Peça a alguém nativo para conferir as traduções em português e espanhol.

**Passo 4: lançamento**
14. [ ] Google Search Console e Bing: verificar o domínio e enviar o `/sitemap.xml`.
15. [ ] Crie um código de lançamento em /admin → Códigos, por exemplo LANCAMENTO50.
16. [ ] Cadastre o Fino no Capterra, no G2 e no GetApp.
17. [ ] Traga os 10 primeiros groomers e peça depoimentos, com autorização.

**Decisões que o Claude espera de você (sem pressa)**
- [x] **Respostas de e-mail:** feito (2026-12-04). As respostas vão para o e-mail da empresa em Ajustes.
- [x] **Barra A–Z da lista de clientes:** feito (2026-12-04). As letras têm 24 px quando a tela cabe, e a checagem de acessibilidade agora testa a barra.
- [x] **Troca de plano no portal do Stripe:** decidido **não** exigir aceitar os Termos de novo (a recomendação). Se mudar de ideia, vira tarefa.
- [ ] **Visual novo do app e do site,** no estilo do MoeGo: áreas desenhadas no mapa, áreas por data e Ajustes em lista agrupada. Mande 2 ou 3 sites de referência e o que mais sente falta de informação.

## Configurações suas (sem código)
- [ ] **Netlify:** confirmar que o deploy do `ddeda90` terminou verde.
- [ ] **Domínio:** comprar finogroom.com (fino.pet é opcional) e pôr `APP_URL` no Netlify com o endereço final.
- [ ] **Stripe ao vivo:** `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` no Netlify.
- [ ] **Stripe → Developers → Webhooks:** endpoint `<APP_URL>/api/stripe/webhook` com os eventos `checkout.session.completed`, `customer.subscription.created`, `.updated`, `.deleted` e **`invoice.paid`** (este dá o crédito da indicação).
- [ ] **GitHub → Duperpower → Settings → Secrets → Actions:** criar `APP_URL` e `CRON_SECRET`. Criar a mesma `CRON_SECRET` no Netlify. Isso liga os lembretes e os e-mails do fim do teste.
- [ ] **`ADMIN_EMAILS`** no Netlify: o seu e-mail (para o /admin e os alertas de erro).
- [ ] **`SUPPORT_EMAIL`** no Netlify, **antes de publicar**: é para onde vão os pedidos de reembolso e de encerramento de conta (os Termos e a Privacidade mostram esse e-mail). Depois de pôr a variável, faça um **novo deploy** (as páginas `/terms` e `/privacy` são geradas no build).
- [ ] Opcional: `ANTHROPIC_API_KEY` (assistente da Ajuda).
- [ ] **Logo do Fino:** mandar o arquivo. Hoje o ícone ainda é o cachorro da Woofers.
- [ ] **Neon:** fazer o ensaio de restauração (`docs/fino-backup-restore.md`) e ver quantos dias de histórico o plano guarda.

## Modo de teste dos pagamentos (até o Stripe existir)
Enquanto a empresa não está aberta e não há chaves do Stripe, o app tem um **modo de teste**: o groomer escolhe o plano mensal (US$29) ou anual (US$290) e "paga" numa página de teste do próprio Fino, **sem cobrança de verdade**. Tudo funciona como vai funcionar com o Stripe: os 14 dias grátis (escolher o plano no teste grátis mantém o teste; a 1ª cobrança é no fim dele, a não ser que faltem menos de 48 horas), os códigos de desconto do /admin → Códigos, a indicação (1º mês grátis para quem foi indicado e US$29 de crédito para quem indicou, uma vez, quando o indicado paga a 1ª cobrança de verdade), e "Gerenciar assinatura" (cancelar no fim do período ou retomar). As renovações e os fins de plano acontecem no job de hora em hora (o mesmo dos lembretes, com `CRON_SECRET`).
- Aparece a faixa **"Modo de teste — nenhuma cobrança real"** na página do plano, nas páginas de teste e no /admin. Se a faixa aparece, ninguém está pagando.
- **Liga sozinho só no desenvolvimento** (no computador de desenvolvimento e nos testes), quando não há `STRIPE_SECRET_KEY`. **No site no ar, só liga com `FAKE_PAYMENTS=1`** no Netlify. Sem essa variável e sem Stripe, o site no ar fica como antes: ninguém paga e nada é bloqueado. Na dúvida, fica desligado: ninguém consegue ativar um plano de graça.
- **Desliga sozinho** quando `STRIPE_SECRET_KEY` for colocada no Netlify: a partir daí vale o Stripe, sem mudar código. Os planos de teste que ainda existirem terminam no fim do período (não renovam de graça) e a pessoa escolhe o plano de novo, agora pelo Stripe. Os códigos de desconto criados no modo de teste (marcados "teste" no /admin) não existem no Stripe: crie de novo depois de ligar o Stripe.
- [ ] **Importante:** **NÃO** deixe `FAKE_PAYMENTS=1` no site no ar quando houver clientes de verdade. Com ela, qualquer groomer "paga" o plano na página de teste sem pagar nada. Apague a variável no Netlify antes de abrir para clientes (ou assim que colocar as chaves do Stripe).
- No modo de teste, o crédito da indicação fica só registrado no Fino (aparece na página do plano de quem indicou); ele não é descontado das cobranças de teste.
- **O crédito de indicação ganho no modo de teste não passa para o Stripe:** quando o Stripe for ligado, esse crédito não vira desconto de verdade. Por isso, `FAKE_PAYMENTS=1` é só para contas de teste, nunca para groomers de verdade.

## Correções jurídicas (2026-11-08, branch `claude/clever-clarke-3ukcxg`)
Spec: `docs/superpowers/specs/2026-11-08-fino-correcoes-juridicas-design.md`. **Isto não é aconselhamento jurídico nem tributário.** Os textos foram reescritos para bater com o que o app faz, mas nenhum advogado os revisou. Nada diz "verificado" nem "em conformidade". Nada vai ao ar sem o seu "pode publicar".

### O que mudou
- **Termos e Privacidade** (`/terms`, `/privacy`) reescritos em inglês simples, com os dados da empresa em marcadores, um e-mail de contato público e o texto correto sobre o STOP do SMS (as respostas chegam ao celular do groomer, que precisa desmarcar o cliente). A Privacidade cita o Neon e o rodapé "Agendado com Fino".
- **Promessas velhas corrigidas** na página do plano, na landing e no site (cobrança antes do fim do teste, "vocês dois ganham um mês", "e-mails do seu e-mail comercial", "exporta tudo", "sem contrato").
- **Consentimento de SMS:** a caixa começa desmarcada na página de agendamento, na ficha de cliente novo e no cadastro manual, e guarda de onde veio (`booking`, `intake`, `manual`, `import_attested`, `legacy`). Clientes importados de planilha só ganham consentimento se o groomer marcar a atestação. A página de descadastro `/u/<token>` está traduzida nos 20 idiomas.
- **Assinatura do Fino:** aviso de renovação automática ao lado do botão de pagar (plano e checkout de teste); caixa obrigatória "Li e aceito os Termos e a renovação automática"; cada aceite fica gravado (versão dos Termos, data, IP, contexto `signup` ou `checkout`).
- **Lembretes por e-mail:** um antes da 1ª cobrança (3 dias antes do fim do teste, para quem já escolheu plano) e um antes da renovação anual (de 15 a 13 dias antes), uma vez cada. O valor é o da próxima cobrança de verdade; se não der para saber, o e-mail diz "plano X, menos o desconto, se houver", sem inventar um valor.
- **Contrato de serviço do groomer:** cada edição vira uma versão nova e guardada; cada assinatura aponta para o texto que o cliente viu; o groomer decide se pede nova assinatura de todos. Apagar um cliente avisa que as assinaturas dele também somem. O modelo inicial sai no idioma do groomer, com o valor da taxa de falta (Ajustes) e a frase "valid for 12 months from signing".
- Frases novas do app do groomer traduzidas nos 19 idiomas; `/terms`, `/privacy` e `/u/<token>` passam no teste de acessibilidade (axe, WCAG 2.2 AA).

### Marcadores a preencher quando a empresa existir
Tudo fica em um único arquivo, `src/lib/legal.ts`. Os marcadores aparecem nas páginas exatamente como estão (entre colchetes), para ninguém esquecer:
- [ ] `company`: `"[NOME DA EMPRESA]"`, o nome jurídico (ex.: "Fino Software LLC" ou "Fino Tecnologia Ltda.").
- [ ] `address`: `"[ENDEREÇO]"`, o endereço registrado (rua, cidade, estado, CEP/ZIP, país).
- [ ] `jurisdiction`: `"[FORO E LEI APLICÁVEL]"`, a lei aplicável e o foro ou arbitragem (e se haverá renúncia a ação coletiva).
- [ ] `dpo`: `"[ENCARREGADO / DPO]"`, nome ou canal do encarregado de dados (só se o advogado disser que precisa).
- [ ] `supportEmail`: vem da variável **`SUPPORT_EMAIL` no Netlify** (se tiver vários, vale o primeiro). Vazia, aparece `"[E-MAIL DE SUPORTE]"`.
- [ ] `termsVersion`: hoje `"2026-12-04"`. **Mude a data sempre que alterar os Termos ou a Privacidade**: é ela que fica gravada em cada aceite.
- [ ] **`SUPPORT_EMAIL` exige novo deploy.** `/terms` e `/privacy` são páginas estáticas, geradas no build: trocar a variável no Netlify não muda o que elas mostram até o próximo deploy.
- [ ] Quando a empresa existir, também: ID fiscal (EIN ou CNPJ) em faturas e no Stripe; agente DMCA (se empresa nos EUA); prazos de retenção; rodapé do site "© 2026 [empresa]"; nome jurídico e endereço no rodapé dos e-mails do sistema; painel do Stripe (nome jurídico, descritor da fatura, URLs dos Termos e da Privacidade, e-mail de suporte, Portal configurado para cancelar no fim do período, Stripe Tax se usar); e contas de terceiros (Google Maps, Anthropic, Resend, Netlify, banco de dados) em nome da empresa, a mesma dos Termos.

### Política de reembolso (opção 2, a que você escolheu)
- **Mensal:** sem reembolso. Cancela quando quiser e usa até o fim do período já pago.
- **Anual:** reembolso proporcional se pedido em até 14 dias depois da cobrança, **por e-mail ao suporte, feito à mão** (não há botão). Está escrito nos Termos, no FAQ e no aviso do plano anual.
- [ ] Confirmar com o advogado se essa política é aceitável (pergunta 11 abaixo).

### Outras pendências que apareceram
- [ ] **Backups do Neon:** confirmar que o histórico e os backups do plano guardam **35 dias ou menos**. A Política de Privacidade promete que os backups somem em até 35 dias. Se o plano guarda mais, ajuste o plano ou o texto.
- [x] **Respostas dos clientes por e-mail:** resolvido em 2026-12-04 (reply-to = e-mail da empresa em Ajustes; sem e-mail, segue o de antes). O FAQ e a Privacidade foram atualizados, data `2026-12-04`. Texto antigo: Quando o cliente responde um e-mail do Fino, a resposta não vai para o groomer. A recomendação é pôr o reply-to como o e-mail comercial do groomer. É uma mudança de comportamento fora desta correção, então ficou na fila. Até lá, o FAQ da landing diz isso com honestidade.
- [x] **Pergunta sua (decidido: não):** trocar de plano no portal do Stripe deve exigir aceitar os Termos de novo? **Recomendação: não** (o aceite já foi gravado ao escolher o primeiro plano, e os preços são os mesmos). Se responder "sim", vira tarefa de código.
- [ ] **Traduções:** as frases novas foram traduzidas para os 19 idiomas, mas precisam de **revisão de falante nativo**, sobretudo as mais jurídicas (aviso de renovação, caixa de aceite, consentimento de SMS, contrato de serviço, descadastro).

### Perguntas para o advogado e o contador
Esta lista é um roteiro para levar a um advogado e a um contador, não é aconselhamento. Onde diz "confirmar", o detalhe ou a vigência atual não estão certos.

**Estrutura da empresa**
1. Para vender em USD pelo Stripe, principalmente para os EUA, o que é melhor: uma **LLC americana** (ex.: via Stripe Atlas, Delaware ou Wyoming) ou uma **empresa brasileira** (Ltda./SLU) exportando serviço? Custos anuais, banco e conta Stripe em cada caso.
2. LLC de sócio único estrangeiro: quais declarações anuais são exigidas (ouvi falar do Form 5472 com 1120 *pro forma*; confirmar), e há imposto federal nos EUA se não houver operação no país?
3. Como a renda de uma LLC no exterior é tributada para mim, pessoa física residente no Brasil (Lei 14.754/2023 sobre entidades no exterior; confirmar o enquadramento), e como declarar no IRPF e no CBE (Banco Central)?
4. Se a empresa for brasileira: há isenção de ISS e de PIS/COFINS na exportação de serviços de software (SaaS) para clientes no exterior? Qual o regime (Simples Nacional, presumido) e o CNAE? Como fica o câmbio (IOF, contrato de câmbio) ao receber do Stripe?
5. A empresa brasileira pode ter conta Stripe que cobra em USD de clientes nos EUA, e em que moeda recebe?

**Impostos sobre a venda**
6. **Sales tax nos EUA sobre SaaS:** em quais estados SaaS é tributado (ouvi dizer que alguns, como Texas, Nova York e Washington, tributam; confirmar a lista) e a partir de quanto faturamento por estado passo a ter obrigação (*economic nexus*, após o caso Wayfair)? Vale ligar o Stripe Tax desde o começo?
7. **VAT/GST** para groomers na UE, no Reino Unido, na Austrália e no Canadá: como é venda B2B, basta o *reverse charge*? Preciso pedir o número de VAT do cliente? E para groomers autônomos sem registro de VAT?
8. Preço "US$29" deve ser mostrado "mais impostos" onde houver imposto?

**Contrato e consumidor**
9. As leis de renovação automática (ARL da Califórnia com a AB 2863, ROSCA e outras estaduais) valem para venda a pequenos negócios e autônomos? O que preciso mostrar no checkout e mandar por e-mail, incluindo para o plano anual?
10. Lei aplicável, foro, arbitragem e renúncia a ação coletiva: o que funciona melhor para uma empresa brasileira ou americana vendendo para groomers americanos?
11. A política escolhida (mensal sem reembolso; anual proporcional em até 14 dias) é aceitável?
12. Regras do programa de indicação: preciso de cuidado com 1099 ou impostos por dar crédito? (Provavelmente não, por ser desconto e não dinheiro, mas confirmar.)

**Privacidade e mensagens**
13. Como operador dos dados dos clientes dos groomers, preciso de DPA com cláusulas-padrão (GDPR) e cláusulas da ANPD (LGPD) para transferência aos EUA? Preciso de encarregado ou representante na UE?
14. A LGPD se aplica a mim se a empresa for brasileira mas os dados forem de clientes nos EUA?
15. Minha exposição à TCPA quando os SMS saem do iPhone do groomer via Atalho: o Fino pode ser considerado "remetente" ou corresponsável? A cláusula de indenização me protege o suficiente?
16. Os e-mails "rebook", carrinho abandonado e pedido de avaliação são comerciais pela CAN-SPAM?
17. O rodapé "Online booking by Fino" nos e-mails e páginas dos clientes do groomer cria algum problema (CAN-SPAM, GDPR art. 28(10))?
18. Preciso registrar agente DMCA?

**Marca**
19. Busca e registro da marca "Fino" no USPTO e no INPI (classes de software). Há conflito com marcas existentes?
20. Se um dia publicar o app na App Store, as regras de pagamento dentro do app da Apple (diretriz 3.1) se aplicam a uma assinatura vendida a empresas? Hoje o app é web (PWA), então isso não pesa agora.

## Conferir no site no ar
- [ ] /admin → Códigos abre. Criar um código de lançamento (ex.: LANCAMENTO50).
- [ ] /admin → Erros abre.
- [ ] Login → "Esqueceu sua senha?" → o e-mail chega e o link funciona.
- [ ] Página do plano mostra o link de indicação.
- [ ] Cadastro, login e booking num iPhone (Safari) e num Android (Chrome) de verdade.

## Depois do domínio
- [ ] Google Search Console: verificar por DNS e enviar `/sitemap.xml`.
- [ ] Bing Webmaster Tools: importar do Search Console.
- [ ] Cadastrar o Fino no Capterra, G2 e GetApp, e pedir avaliações aos primeiros clientes.

## Site (feito na noite de 2026-11-07, ver `docs/site-noite.md`)
- [ ] Ler os textos das páginas novas (/features, /pricing, /mobile-grooming-software, /mobile-grooming-route-planner, /switch, /guides) e pedir ajustes.
- [ ] Contar sua história para a página "Sobre" (opcional, só se quiser).
- [ ] Publicar ("pode publicar") quando aprovar.

## Onda 1 pronta (2026-11-08, branch `claude/clever-clarke-3ukcxg`)
O que o groomer ganhou (detalhes na spec `docs/superpowers/specs/2026-11-07-fino-vantagem-competitiva-design.md`):
- **Boletim pós-banho:** depois da visita, o dono do pet recebe um link (`/g/...`) com a foto, as etiquetas da tosa (calmo, nervoso, nós, unhas feitas...), a observação e o botão "Agendar o próximo" já com a data certa. O groomer manda pelo WhatsApp, SMS ou e-mail no cartão "Relatório de banho e tosa" da visita (é o nome do boletim no app em português).
- **Etiquetas da tosa:** marcar em um toque como o cão se comportou e o que foi feito.
- **"Agendado com Fino":** um rodapé discreto nas páginas do cliente e nos e-mails. Quem clica e assina vira indicação do groomer.
- **Preencher o buraco:** a página `/fill/<dia>` mostra o tempo livre do dia e quem convidar (lista de espera primeiro, depois os clientes atrasados mais perto), com a mensagem pronta para mandar. Aparece no Hoje e depois de um cancelamento ("Preencher este horário").
- **Painel de indicadores:** em Relatórios e no Hoje: faturamento, ticket médio, taxa de retorno, ocupação, faltas e cancelamentos, clientes atrasados, boletins enviados e convites que viraram agendamento, comparando com o mês (ou a semana) anterior. Groomer sem permissão de relatórios não vê valores.
- **Botões "Enviar pelo meu celular":** WhatsApp e SMS saem do celular do groomer, sem custo para o Fino.
- Tudo traduzido nos 20 idiomas do app.

O que precisa de você:
- [ ] **E-mail automático do boletim (opcional):** se quiser que o boletim vá sozinho por e-mail depois do fechamento, ligar em **Ajustes → Mensagens e e-mail → Relatório de banho e tosa**. Desligado (o padrão), o groomer manda pelo botão.
- [ ] **Traduções (opcional):** as frases novas foram traduzidas para os 19 idiomas. Se quiser, peça a alguém nativo para revisar (sobretudo espanhol e português).
- [x] **Aceitar o Lighthouse abaixo da meta:** as imagens foram otimizadas em 2026-12-04 (logo 84 → 25 KB, van 66 → 42 KB, WebP). a meta era desempenho ≥97, e as medições deram 91–98 no `/book` e 95–97 no `/g` (tabela abaixo). A causa principal são as imagens grandes da empresa de teste, não a Onda 1. Responder "aceito" ou pedir a otimização das imagens agora.
- [x] **Privacidade × rodapé "Agendado com Fino":** resolvido na revisão jurídica (ver "Correções jurídicas" abaixo): a Política de Privacidade agora descreve o rodapé. A dúvida sobre CAN-SPAM e GDPR art. 28(10) segue nas perguntas ao advogado (item 17).
- [x] **Boletim e observação da tosa:** a nota só para o groomer já existe: "Visit notes" em cada visita (o cliente não vê). a observação da tosa aparece no boletim do cliente. O formulário agora avisa embaixo do campo ("O cliente vê esta nota no relatório de banho e tosa."). Uma observação separada, só para o groomer, ficou para depois.

Problemas antigos encontrados nos testes (já existiam antes da Onda 1, não foram mexidos). Estes cinco testes já falhavam no começo da branch (`614a5b8`), do mesmo jeito:
- [x] (2026-11-30: era o ambiente de teste; passa) **Hoje no modo mapa, teste do pino da rota:** o teste `today-map.mjs` falha no passo em que o cartão da 2ª visita deveria destacar o pino 2 (`.route-pin-active`).
- [x] (2026-11-21: passa agora) **Agendamento abandonado:** `abandoned.mjs` não encontra "Abandoned step: Address" no cartão da cliente (ela aparece como "Contacted").
- [x] (2026-12-04: passa; o cliente do teste precisa ter um pet) **Clientes por perto:** `nearby.mjs` espera a ⭐ logo depois da visita das 9–11 e recebe "⭐ 7:00 AM, ⭐ 11:00 AM".
- [x] (2026-11-30: era o ambiente de teste; passa) **Sem internet:** `offline.mjs` não chega ao /today no login pelo endereço alternativo (127.0.0.1:3099). Parece coisa do ambiente de teste.
- [x] (2026-12-04: o teste contava a lista, mas Hoje abre no mapa; agora usa ?view=list e passa) **Equipe e backup:** `team-backup.mjs` falha em "Today defaults to your own route (1 stop)".
- [x] (2026-12-04: corrigido, fica abaixo dos cartões) **Hoje no modo mapa, "Cancelado ou faltou":** essa seção fica por cima dos cartões das visitas. Precisa de ajuste de layout.

Lighthouse (celular, build de produção `npm run build && npm start`, 3 medições cada, em 2026-11-08):

| Página | Desempenho | Acessibilidade | Boas práticas | SEO | LCP | CLS |
|---|---|---|---|---|---|---|
| `/book/woofers` | 91 / 96 / 98 | 100 | 100 | 100 | 2,4–3,3 s | 0 |
| `/g/<token>` (boletim) | 95 / 96 / 97 | 100 | 100 | 66 (de propósito: a página tem `noindex`) | 2,5–2,7 s | 0 |
| `/book/woofers` no começo da branch (`614a5b8`), para comparar | 96 / 97 / 97 | 100 | 100 | 100 | 2,1–2,8 s | 0 |

- [ ] **Desempenho abaixo de 97 em algumas medições:** a página de agendamento pesa o mesmo de antes da Onda 1 (diferença de 0,4 KB), então a variação é do teste. O que segura o LCP é a imagem grande da empresa de teste (`van.jpg` no booking, o logo `logo-light.png` de 84 KB no boletim): o Lighthouse sugere WebP/AVIF e tamanhos por tela. Vale fazer quando o logo do Fino e as imagens de verdade chegarem.

## Próximas etapas de código (pedir quando quiser)
1. `/moego-alternative`, só com fatos conferidos no site oficial, com data.
2. Importar planilhas do MoeGo e do DaySmart.
3. Cobrança de cartão do cliente final (Stripe Connect: sinal e taxa de falta).

Detalhes em `docs/fino-technical-roadmap.md` e `docs/fino-audit.md`.

## Lista de mudanças da revisão (juntando para fazer de uma vez, a pedido do dono)
Atualizado em 2026-11-07, durante a revisão do site de prévia. Não começar antes de ele dizer que terminou a lista.

1. **Configuração inicial (etapa de serviços):** hoje só mede o cão por altura, em polegadas. Perguntar primeiro "por altura ou por peso", com a unidade do país (cm/kg no Brasil, in/lb nos EUA) e a opção de trocar.
2. **Site "cru":** falta informação. Esperar a lista do dono sobre o que falta (textos, seções, fotos).
3. **Logomarca nova:** o dono vai mandar as versões (fundo transparente, com fundo, cores). Aplicar no ícone do app, no site, na imagem de compartilhamento e nos e-mails.
4. **Google Agenda com um clique (OAuth):** botão "Conectar Google Agenda", login e permissão do Google, e as visitas sincronizam sozinhas. Tirar o script colado. Precisa de um projeto no Google Cloud e da verificação do app pelo Google.
5. **SMS (decidido):** tirar o Atalho do iPhone do caminho principal. No plano de US$29 ficam e-mail, notificações e os botões "Enviar por WhatsApp" e "Enviar SMS", que abrem o celular do groomer com a mensagem pronta (grátis). **Depois:** um adicional pago com envio automático, por SMS (Twilio) e/ou WhatsApp (API oficial da Meta), em pacote mensal com margem, para aumentar o ticket médio. Levantar os preços atuais antes.
6. **Apps na App Store e no Google Play:** embrulhar o app atual (Capacitor), com notificações nativas. O dono vai abrir as contas de desenvolvedor (Apple e Google), de preferência como empresa.
7. **Página de agendamento embutida (decidido: liberar):** todo groomer assinante pode embutir a página de agendamento e a ficha de cliente novo no próprio site. As outras telas continuam proibidas de ser embutidas.
8. **Configuração inicial, serviços:** o groomer tem que poder incluir e remover serviços e também categorias ali mesmo, sem ir aos Ajustes.
9. **Primeiro cadastro de cão:** a raça é obrigatória.
10. **Configuração inicial, clientes:** depois de cadastrar um cliente pela configuração inicial, voltar para a etapa de concluir a configuração, e não largar o groomer em outra tela.
11. **Prévias do Netlify (não vale mais: elas usam o banco de produção e ficam desligadas):** ligar "Deploy Previews" no site, para o PR #1 gerar o link de revisão (o dono está revisando pela prévia da sessão por enquanto).

## Publicado em 2026-12-24
Relatórios novos, "E-mails recentes", tela de revisar antes de aceitar um agendamento online, página de Marketing nova, relatório do cliente por período (com valores editáveis), números clicáveis no perfil do cliente e a página de agendamento tentando de novo sozinha quando não carrega.

Falta o dono fazer (fora do código):
- [ ] **Lentidão e erros:** o banco grátis (Neon) dorme e demora para acordar. Para acabar de vez: plano pago do Neon com a opção de dormir desligada. Conferir em Neon → Usage se as horas do mês estão perto do limite.
- [ ] **Lembretes automáticos:** criar CRON_SECRET e APP_URL no Netlify e nos segredos do GitHub Actions (o agendador de mensagens está parado sem eles).
- [ ] **E-mails indo para o spam:** Resend com o domínio próprio, mais o registro DMARC (`_dmarc` TXT `v=DMARC1; p=none;`), RESEND_API_KEY e EMAIL_FROM no Netlify.
