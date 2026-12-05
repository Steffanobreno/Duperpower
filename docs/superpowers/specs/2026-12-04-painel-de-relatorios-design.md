# Painel de relatórios, metas e despesas (design)

Data: 2026-12-04. Abordagem A escolhida pelo dono para o painel. Para as despesas, também a A, com a leitura automática da foto (B) como opção. Projeto 1 de 2; o projeto 2 (clientes agrupados por região, filtro na agenda e mensagem em massa para dias vazios) vem depois, com um desenho próprio.

## Por quê
O dono quer abrir Reports como o diretor financeiro de uma empresa de serviços e ver o quadro completo:
- quanto entrou e de que jeito (forma de pagamento);
- por onde o cliente veio;
- que perfil de cliente pede mais;
- quais regiões pedem mais;
- tamanho de cachorro;
- em que datas.

Referência visual: os painéis de finanças do Dribbble que ele mandou (Nixtio, "Financial Dashboard Mobile App"). Eles têm:
- um cartão grande com o total;
- uma rosca colorida com as porcentagens embaixo;
- barras por dia da semana;
- a lista dos últimos pagamentos.

## Objetivos
- Transformar a tela **Reports** (`/reports`) num painel bonito, detalhado e clicável, no celular primeiro.
- **Rosca** com botões para trocar o que ela mostra. **Tocar numa fatia** mostra o que está dentro dela.
- **Períodos para trás e para frente:**
  - para trás: esta semana, semana passada, semana retrasada, últimos 15 dias;
  - para frente: próxima semana, próximos 15 dias;
  - os de hoje continuam: hoje, este mês, 30 dias, este ano e de/até.

- **Metas, projeção, visão semanal e indicadores** de uma empresa séria de serviços.
- **Despesas** (combustível, seguro, manutenção do carro, despesas gerais), para o painel mostrar **lucro** e **margem**.

## Fora do escopo
- Agrupar clientes por região na tela Clientes, filtro na agenda e mensagem em massa (projeto 2).
- Gráficos no PDF e no CSV. Os dois continuam como estão.
- Mudar como os números são calculados hoje.

## O que seria um fracasso
- **Números que não batem:** a soma das fatias tem que dar o total do cartão do topo, e o total tem que ser o mesmo da tela de hoje e do PDF.
- **Tela mais lenta:** a página não ganha biblioteca de gráficos nem JavaScript pesado.
- **Visual "de IA" ou genérico:** gradientes à toa, emojis, cartões iguais repetidos.

## Abordagens
- **A (escolhida):** a própria tela Reports vira o painel, com os gráficos desenhados em SVG pelo servidor.
  - Fica leve, funciona com o tema claro e o escuro e não precisa de nada novo instalado.
  - Tocar numa fatia é um link (`?by=…&slice=…`), então funciona até sem JavaScript, e o botão Voltar do celular desfaz.
- **B:** a mesma tela com uma biblioteca de gráficos (Recharts). As animações e as dicas ao tocar saem de graça, mas a página fica bem mais pesada para abrir no celular.
- **C:** uma tela "Dashboard" nova, deixando Reports como está. Ficariam dois lugares mostrando quase a mesma coisa.

## Regras dos números (as de hoje, mantidas)
- **Recebido:** os pagamentos (valor + gorjeta) das **visitas do período**, contados pela data da visita e não pela data do pagamento. É a regra que corrigiu o relatório de 24/11 e foi confirmada pelo dono.
- **Esperado:** o preço dos serviços das visitas do período que não foram canceladas, usando os status em `LIVE` (`src/lib/data/reports.ts`).
- **Período no futuro** (próxima semana, próximos 15 dias): ainda não há dinheiro recebido. O cartão do topo mostra o **Esperado** com o rótulo "Booked". A rosca usa o esperado em todas as visões, e "Forma de pagamento" mostra "Nada recebido ainda".
- **Comparação:** o mesmo número no período anterior de mesmo tamanho (a semana anterior, os 15 dias anteriores…), mostrado em %. Sem dado anterior, a comparação não aparece.

## Estrutura aprovada pelo dono (2026-12-04): início limpo + uma página por estatística
"Todos os dados da empresa na palma da mão, mas nada poluindo o dashboard. Clean e clicável, mudando de página para cada estatística."

- **`/reports` (início) mostra só:**
  - os chips de período;
  - o cartão do topo: recebido, % contra o período anterior, anel da meta e projeção;
  - uma **grade de cartões pequenos**, cada um com um número, um rótulo e uma setinha ▲▼ contra o período anterior;
  - os botões PDF/Excel e "Add expense".

  Nada de tabela nesta tela.
- **Cada cartão abre a sua página `/reports/<estatística>`,** no mesmo período (`?period=` ou `?from&to`), com um gráfico, os comparativos e a lista:

| Cartão | Página |
|---|---|
| Revenue | por dia/semana/mês; **comparativos**: esta semana × as 8 anteriores, este mês × os 12 anteriores, este ano × o ano passado (mês a mês); tabela de hoje "By day/week/month" |
| Average ticket | ticket médio, **valor mais baixo e mais alto** (com a visita), distribuição por faixa de valor ($0–50, 50–100, …) |
| Tips | total, % sobre o recebido, **melhores clientes em gorjeta** (total e média), gorjeta média por forma de pagamento |
| Payments | a rosca por forma de pagamento + a lista de pagamentos; não pago (Unpaid) |
| Services | a rosca por serviço, o ranking com o valor e a quantidade |
| Clients | novos / voltaram / fiéis, **melhores clientes** (por valor), clientes que sumiram (sem visita há mais de 2× o intervalo deles) |
| Where from | as roscas "Agendado por" e "Como conheceu", e o funil do site |
| Regions | a rosca por Área e o top ZIPs |
| Dogs | por tamanho, número de cachorros, por raça (top 10) |
| Appointments | agendadas, concluídas, canceladas, no-show, ocupação, % de clientes que já marcaram a próxima |
| Expenses & profit | despesas por categoria, lucro, margem, mês a mês |

- **As roscas e o "tocar na fatia"** descritos abaixo moram nessas páginas, não no início.
- **Voltar:** a seta ← de cada página volta ao início com o mesmo período.
- "This month so far" (os KPIs de hoje) passa a ser coberto pelos cartões e sai do início.

## A tela (rascunho anterior, válido para as páginas de detalhe)

```
[Reports]                                   [Payroll]
(Hoje) (Esta semana) (Semana passada) (Retrasada) (15 dias) (Próx. semana) (Próx. 15 dias) (Mês) …   ← chips que rolam para o lado
┌────────────────────────────────────────────────┐
│ Recebido · 24–30 nov                            │  cartão grande, cor da marca (navy)
│ $4.820                     ▲ 12% vs semana ant. │
│ incl. $410 gorjetas · esperado $5.100           │
│ ▁▃▅▂▇▆▃  (barrinha por dia)                     │
└────────────────────────────────────────────────┘
 [Pagamento] [Origem] [Serviço] [Tamanho] [Região] [Clientes]   ← troca o que a rosca mostra
        ◯  rosca com o total no meio
 ● Cartão  $2.300  48%     ● Cash  $1.500  31%   …  (legenda: cor, nome, valor, %)
 — ao tocar numa fatia —
 "Cartão · 14 visitas · $2.300"   lista: data · cliente · valor  (cada linha abre a visita)
Por dia: barras (recebido; no futuro, esperado). Tocar numa barra abre aquele dia.
Últimos pagamentos: 5 linhas (cliente, forma, valor, data).
Detalhes: as seções de hoje (Money, Appointments, By day/week/month, top clientes), fechadas numa área "More details".
This month so far (os KPIs de hoje): continua, abaixo dos detalhes.
PDF / Excel: continuam.
```

## As visões da rosca
Cada visão mostra o valor e a %. Fatias pequenas (abaixo de 4%) se juntam em "Other" quando a visão tem mais de 6 fatias. Sempre há uma fatia "Sem informação" quando faltar o dado, para a soma bater.

| Visão | Fatias | Medida |
|---|---|---|
| Pagamento | forma de pagamento (Cash, Card, Zelle, Venmo…) | recebido (valor + gorjeta) |
| Origem | "Booked online" / "Booked by you" (`appointments.source`) e, numa linha abaixo, "Como conheceu" (`clients.referral_source`) | esperado |
| Serviço | nome do serviço (`appointment_services.name`) | esperado |
| Tamanho | Small / Medium / Large / X-Large / sem tamanho (`pets.size_class`) | número de cachorros (o valor aparece ao lado) |
| Região | as Áreas de Ajustes, pela cor de cada área, casando o ZIP da visita com os `zip_codes` da área; sem área = "Outside your areas" | esperado |
| Clientes | Novos / Voltaram / Fiéis (3+ visitas nos últimos 12 meses) | esperado |

Escolhas minhas, para o dono conferir:
- **Origem com duas linhas:** "como agendou" e "como conheceu" são perguntas diferentes, e as duas respondem "por onde veio".
- **Perfil de cliente** = novo / voltou / fiel. É o que dá para saber sem perguntar nada a mais ao cliente.
- **Região usa as Áreas que já existem.** Quem não criou áreas vê os ZIPs mais pedidos, com até 6 fatias e o resto em "Other".

## Clicável
- **Rosca e legenda:** cada fatia e cada linha da legenda é um link para `?by=<visão>&slice=<chave>`. A fatia escolhida fica destacada, a lista aparece logo abaixo, e tocar de novo fecha.
- **Barras por dia:** cada barra é um link para aquele dia (`?from=d&to=d`).
- **Listas:** cada linha abre a visita.
- Acessibilidade: cada fatia tem um nome lido pelo leitor de tela ("Card, $2,300, 48%"), e as cores não são a única pista, porque a legenda tem texto. A checagem `a11y.mjs` precisa passar.

## Visual
- As cores do próprio app (tokens do tema claro e do escuro), sem copiar o preto/amarelo das referências.
- Cartão do topo em navy com o número grande.
- Paleta fixa de 6 cores distinguíveis para as fatias, que funciona nos dois temas. As Áreas usam a cor que o dono escolheu para cada uma.
- Números com algarismos de largura igual.
- Sem animação pesada: no máximo um leve crescimento da rosca ao abrir, e nada para quem pediu menos movimento no celular.

## Períodos
- Novas chaves em `src/lib/report-period.ts`: `last_week`, `week_before`, `last15`, `next_week`, `next15`.
  - A semana começa na segunda-feira, como hoje.
  - "15 dias" = hoje e os 14 dias anteriores; "próximos 15 dias" = amanhã e os 14 seguintes.
- O período anterior para a comparação é calculado a partir do `from/to`.
- O PDF e o CSV aceitam as chaves novas, porque usam o mesmo `reportPeriod`.

## Traduções
Todas as frases novas do dono vão para os 19 idiomas (`node scripts/owner-keys.mjs` + os arquivos de idioma), e `tests/i18n-check.mjs` precisa passar.

## Testes (além dos de cada etapa)
- **Despesas:** lançar com foto, editar, apagar; a fixa se repete no mês seguinte (rotina chamada no teste); o lucro bate com recebido − despesas.
- **Meta:** definir a meta, ver o anel; a projeção com dados conhecidos dá o valor esperado.
- **Funil:** abrir `/book/woofers` conta uma visualização; um robô não conta.
- **Ler a foto:** testado com um servidor falso no lugar do Claude, como os e-mails do Resend.

## Testes do painel
- **Unitário:** as faixas de datas dos períodos novos (virada de mês e de ano, semana começando na segunda) e o período anterior.
- **E2E novo `tests/e2e/reports-dashboard.mjs`:**
  - cria visitas e pagamentos conhecidos;
  - confere que o total do cartão = a soma das fatias em cada visão = o total de hoje;
  - toca numa fatia e vê a lista certa;
  - confere a semana passada e a próxima semana (esperado);
  - a fatia "Sem informação" aparece quando falta o dado.
- Os testes de hoje (`reports-by-visit`, `kpis`, `a11y`, `look`) continuam passando.

## Decisões de detalhe (minhas, depois da revisão)
Estas decisões vieram das perguntas do revisor. O dono pode corrigir qualquer uma.

- **Cada visão bate com a sua própria medida.**
  - O cartão do topo mostra as duas medidas: **Recebido** em grande e **Esperado** na linha de baixo. No futuro, o Esperado vem em grande.
  - O centro da rosca mostra o total da visão escolhida.
  - A regra de "bater" é por medida: a soma das fatias de "Pagamento" = Recebido; a soma das fatias das visões em dinheiro = Esperado; a soma de "Tamanho" = cachorros agendados. Tudo igual ao que a tela de hoje calcula.
- **Pagamento:** conta cada pagamento (uma visita paga metade em cash e metade no cartão aparece nas duas fatias), e a lista mostra um pagamento por linha.
  - Os pagamentos de visitas canceladas contam, como hoje.
  - Não há "Sem informação", porque todo pagamento tem forma.
- **Esperado e Serviço:** o Esperado de hoje já é a soma das linhas de serviço (`appointment_services.price_cents`). Por isso a soma por serviço dá exatamente o Esperado. Uma visita com 2 serviços aparece nas duas fatias, cada uma com o seu valor.
- **Origem vira duas visões** (chips separados, `by=booked` e `by=found`):
  - **Agendado por:** "Booked online" / "Booked by you".
  - **Como conheceu:** o `referral_source` do cliente. Cada visita conta com o valor dela, e sem resposta = "Sem informação".

  Os chips ficam: Pagamento, Agendado por, Como conheceu, Serviço, Tamanho, Região, Clientes.
- **Clientes,** classificados uma vez no período:
  - **Novo:** nenhuma visita ativa (status em `LIVE`) antes da primeira visita dele no período. Clientes importados com histórico importado não são novos.
  - **Fiel:** 3 ou mais visitas ativas nos 12 meses que terminam no fim do período, contando as do período.
  - **Voltou:** o resto.
  - Visitas canceladas, recusadas e de lista de espera não contam.
  - Medida: o Esperado das visitas dele no período.
- **Região:** usa o ZIP da visita.
  - Visita sem ZIP = "Sem informação", e ZIP fora de todas as áreas = "Outside your areas". São fatias separadas.
  - Um ZIP em duas áreas conta só na primeira, em ordem alfabética, para não contar duas vezes.
  - Sem nenhuma área criada, mostra os ZIPs mais pedidos.
- **Comparação num período futuro:** Esperado contra o Esperado do período anterior de mesmo tamanho.

## Metas e projeção
- **Meta do mês** em dinheiro recebido. O dono define em Reports, num botão "Set goal" no cartão do topo. Fica guardada por mês (`business_goals`: business_id, month `yyyy-mm`, revenue_cents). Um mês sem meta própria usa a do mês anterior, até o dono mudar.
- **Anel de progresso** no cartão do topo, em períodos que caem dentro de um mês só: "68% of goal · $3,800 to go · 9 working days left". Os dias úteis vêm do horário de trabalho e dos dias fechados que o app já tem.
- **Projeção do mês** = recebido até hoje + esperado das visitas agendadas daqui até o fim do mês + estimativa para os dias úteis ainda vazios.
  - A estimativa = média recebida por dia útil nas 4 semanas anteriores × dias úteis sem nenhuma visita.
  - Aparece como "On track to ~$11,400". Ela some em períodos passados.
- **Meta de lucro:** fora por enquanto. A meta é de faturamento, e o lucro aparece ao lado.

## Visão semanal
- Uma faixa "Last 8 weeks": 8 barras, uma por semana (de segunda a domingo), com o recebido e uma linha da meta semanal (meta do mês ÷ semanas do mês).
- A semana atual fica destacada, e tocar numa semana abre aquele período.

## Indicadores (cartões pequenos abaixo da rosca, 2 por linha)
Cada um vem com a comparação com o período anterior.

| Indicador | Conta |
|---|---|
| Ticket médio | recebido ÷ visitas concluídas |
| Por hora | recebido ÷ horas agendadas das visitas concluídas |
| Por dia de rota | recebido ÷ dias com pelo menos 1 visita concluída |
| Ocupação | a de hoje (`kpis.ts`, occupancy) |
| Voltam | % dos clientes do período que já têm uma próxima visita marcada |
| No-show | % das visitas do período |
| Clientes novos | o número de hoje |
| Lucro e margem | recebido − despesas, e (recebido − despesas) ÷ recebido; aparece quando houver despesa no período |

## Funil do agendamento online ("olhos")
- **Viram a página:** contagem nova, só um número por dia por empresa (`booking_page_views`: business_id, day, views), sem cookie e sem dado pessoal. Conta uma vez por carregamento da página `/book/<slug>`, sem contar robôs (user-agent com "bot").
- **Começaram:** os rascunhos que o app já guarda (`booking_drafts`).
- **Agendaram:** visitas com `source = 'online'` criadas no período.
- Aparece como uma barra de 3 degraus com as % entre eles: "120 viram → 34 começaram → 19 agendaram".

## Mapa do dinheiro
- A visão "Região" da rosca, mais uma lista "Top ZIP codes": ZIP, visitas, esperado e recebido, os 10 primeiros.
- Um mapa com bolhas por ZIP fica para o projeto 2 (regiões), que vai usar o mesmo mapeamento.

## Despesas (tela nova: Expenses)
- **Onde fica:** no menu, perto de Reports, e com um atalho "Add expense" em Reports. Precisa da permissão `payments`, como Reports.
- **Lançar:**
  - campos: valor, data (hoje por padrão), categoria, quem recebeu (opcional, ex.: Shell, Geico) e nota;
  - foto ou print da invoice (JPEG, PNG ou PDF, até 5 MB), guardado no banco como as fotos de pet;
  - categorias fixas: Fuel, Insurance, Vehicle maintenance, Supplies, Phone & software, Other. O dono pode acrescentar outras em Settings → Client and pet options, na mesma lista onde já ficam as tags.
- **Despesa fixa:** "Repeats every month" no lançamento. O app cria o lançamento do mês sozinho no mesmo dia (dia 31 vira o último dia de meses mais curtos), pela rotina diária que já existe (`/api/cron/…`). Parar a repetição não apaga os meses que já foram lançados.
- **Lista:** por mês, com total por categoria no topo, cada lançamento com 📎 se tiver anexo; tocar abre para editar ou apagar.
- **Ler a foto (opcional, B):**
  - O botão "Read receipt" aparece só quando `ANTHROPIC_API_KEY` está configurada. Ele manda a imagem ao Claude e preenche valor, data, quem recebeu e categoria.
  - O dono confere e salva: nada é salvo sozinho.
  - Sem a chave, o botão não aparece. Cada leitura custa uma fração de centavo.
- **No painel:**
  - uma visão "Expenses" na rosca, por categoria;
  - o lucro no cartão do topo, quando houver despesa;
  - lucro e margem nos indicadores.
- **PDF e CSV de Reports:** ganham uma seção de despesas e o lucro.
- **Tabela** `expenses`: id, business_id, day, amount_cents, category, payee, note, receipt (bytea), receipt_type, repeat_monthly (bool), series_id, created_by, created_at.

## Ordem de construção
1. **Períodos novos + painel:** cartão, rosca com as 7 visões, toque na fatia, barras por dia, últimos pagamentos.
2. **Metas, projeção, visão semanal e indicadores.**
3. **Despesas:** tela, despesa fixa e anexo; depois a visão "Expenses", o lucro e o PDF/CSV.
4. **Funil e top ZIPs.**
5. **Ler a foto com IA** (opcional).

Cada etapa é testada e fica pronta para publicar sozinha. O dono publica quando quiser, de uma vez.

## Fica para quem constrói
- Desenho exato dos arcos em SVG, espaçamento e tamanhos.
- Como juntar as consultas (a página já faz várias em paralelo em `report()`).
- O texto exato dos rótulos em inglês, no estilo das frases que o app já tem.
