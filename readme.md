# Alta Fix — Copiloto Comercial B2B

Plataforma de gestão comercial desenhada sob medida para a distribuidora de autopeças. O sistema responde a três perguntas em segundos: **Como estamos? Onde está o problema? O que fazer agora?**

O foco é a **ação prática**: diagnóstico de perda e ganho de carteira, inteligência geográfica, relatórios executivos em PDF, reuniões 1:1 com zero scroll e uma fila de trabalho diária para o time de vendas (Agenda, Cliente 360 e WhatsApp contextual).

---

## 🏗️ Arquitetura e Tecnologias

- **Frontend:** HTML5, CSS3 (Design System próprio, Mobile-First) e JavaScript Vanilla (ES6 Modules, sem build).
- **Backend/Auth:** Supabase (PostgreSQL + Auth + RLS).
- **Hospedagem:** Cloudflare Pages (`altafix.pages.dev`).
- **Gráficos:** Chart.js.
- **Importação:** SheetJS (XLSX) com leitura assíncrona, mapeamento dinâmico de colunas e cruzamento de dados.
- **Integração:** WhatsApp via `wa.me` (mensagem pré-preenchida, o vendedor revisa e envia) e relatórios para impressão/PDF.

---

## 📁 Estrutura de Pastas

```text
├── index.html                 # Estrutura principal (todas as views e modais fixos)
├── css/
│   └── style.css              # Design System, responsividade e animações
├── img/
│   └── logo.png
└── js/
    ├── main.js                # Bootstrap, Auth, navegação, filtros globais e funções globais (window._*)
    ├── state.js               # Estado global (state, ui, session)
    ├── utils.js               # Helpers (formatadores, normalização de nomes, toast, modais, abrirWhatsApp)
    ├── calc.js                # Regras de negócio (metas, projeções, dias úteis, ABC/RFM,
    │                          #   identificação de cliente nas ligações)
    ├── calc_diagnostico.js    # Motor do MoM (truncagem, agregações, migração)
    ├── supabase.js            # Comunicação e sincronização (carga paginada, Bulk Insert)
    ├── importer.js            # Parsing das planilhas e travas de segurança
    ├── whatsapp.js            # Mensagem de abordagem por vendedor + situação do cliente
    └── views/
        ├── painel.js          # Cockpit (Macro), Relatório Matinal e impressão
        ├── agenda.js          # Fila de trabalho (Retornos, Recompra, Reativar, Modo Foco)
        ├── cliente360.js      # Ficha 360 do cliente (modal)
        ├── ligacoes.js        # Histórico e cadastro de ligações
        ├── equipe.js          # Ficha 1:1 do vendedor (Movimentação, Diário)
        ├── clientes.js        # CRM tático (Busca Universal, Ordenação, Variação)
        ├── produtos.js        # Visão de Produtos
        ├── analise.js         # Diagnóstico (YoY, MoM, Geo, Heatmap, PDF)
        ├── diagnostico.js     # Gráfico/tela do diagnóstico MoM (waterfall)
        └── config.js          # Importação, Metas, Vendedores e Transferência de Carteira
        🖥️ Principais Funcionalidades
1. Cockpit (Macro)
KPIs de ritmo (Faturado, Falta, Projeção, Precisa/Dia) calculados com base nos dias úteis reais do calendário.

Filtros por Mês ou Período customizado (data inicial/final) e toggle Incluir admins (padrão desligado).

Radar de "Atenção Agora" com botões de ação rápida (Ligar / WhatsApp) para vendedores e clientes críticos.

Relatório Matinal em texto pronto para colar no WhatsApp do time.

2. Análise & Performance (Centro de Inteligência)
YoY (Ano contra Ano): comparação histórica com leitura de crescimento; inclui vendedores inativos com histórico; trata base 2025 = 0 com o selo "SEM BASE 2025"; respeita o toggle Incluir admins.

MoM (Mês vs Mês) — "Por que caiu?"

Régua única de truncagem (01–diaRef) para totais, pedidos, listas e cidades: o número do topo sempre fecha com a soma das movimentações.

KPIs: Mês Anterior (mesma janela), Mês Atual (realizado em destaque + projeção no hint), Variação (mesma janela), Meta (% realizado).

"Resumo de Impacto" (Perdidos / Queda / Novos-Reativados / Aumento) com drill-down clicável e modal detalhado.

Diferença Novo × Reativado pela primeira compra; estornos/negativos não entram como crescimento; piso de ruído de R
500
p
o
r
c
i
d
a
d
e
e
R
500porcidadeeR 50 por cliente.

Detecção de Migração ("Migrou p/ Vendedor X") usando a mesma janela truncada.

Relatório Executivo em PDF alinhado à régua da tela.

Respeita o toggle Incluir admins; o cache é invalidado ao alternar o toggle.

Inteligência Geográfica: Top 10 cidades (por maior impacto atual/anterior), evolução Top 3, tabela Risco × Oportunidade, filtros de período (Mês/Trimestre/Semestre/Ano) e cidade. Cidade vazia cai em MARABÁ (fallback central). Respeita o toggle Incluir admins.

Mapa de Calor: matriz Vendedor × Mês com consistência do time, respeitando escopo/modo vendedor e incluindo inativos com venda no ano; respeita o toggle Incluir admins.

Performance: cache de resultados do MoM, skeleton loading e render em duas etapas; o cache do MoM é invalidado quando os dados são recarregados ou quando o toggle Incluir admins muda.

3. Equipe (Ficha 1:1)
Layout de 3 colunas (zero scroll) otimizado para reuniões frente a frente.

Diagnóstico MoM individual, alertas de dependência e movimentação da carteira (Top 5 perdidos / novos / reativados).

Diário de Bordo sincronizado na nuvem e botão "Gerar Resumo" para enviar o combinado via WhatsApp.

Impressão da Ficha 1:1 com tabela "Movimentação da Carteira".

4. Clientes, Agenda, Ligações e Cliente 360
Clientes: busca universal (nome, código, CNPJ ou cidade, ignorando acentos), filtros por variação de mês, ordenação clicável e, em cada linha, os botões Cliente 360 (👁️), WhatsApp e Ligar.

Agenda (Operação): fila de trabalho com quatro tipos de tarefa:

Retorno atrasado / Retorno hoje: a ligação mais recente do cliente tem "próximo contato" vencido ou de hoje.

Hora da recompra: cliente dentro do ciclo de recompra (mediana de dias entre compras).

Reativar / Sumidos: cliente muito além do ciclo.

Modo Lista e Modo Foco (um cliente por vez, botões grandes no mobile), impressão da lista filtrada.

Em ambos os modos: botões 👁️ Cliente 360, Zap e Ligar.

Ligações: histórico e cadastro de ligações (status: Prospecção, Retornar, Aguardando, Venda, Sem interesse). KPI "Retornos pendentes" conta um por cliente (a ligação mais recente ainda com retorno marcado). Ao registrar uma venda sem próximo contato, o sistema agenda um retorno automático pelo ciclo de recompra do cliente. Telefone preenchido na ligação sobrescreve o telefone do cadastro (somente telefone; nome e código não são alterados).

Cliente 360: ficha em modal com perfil (última compra, valor total, nº de compras, ticket médio, média mensal, telefone, selos de situação/ABC/RFM), vendas dos últimos 5 meses, Top 5 produtos, últimas ligações e observações. Tem WhatsApp, Nova ligação e Imprimir.

WhatsApp contextual (whatsapp.js): os botões "Zap" abrem o WhatsApp com mensagem pronta, montada a partir de:

Quem envia: vendedor logado; se for diretor, o "Modo: vendedor" escolhido; senão, o responsável pela carteira.

Situação do cliente: retorno, retorno atrasado, recompra, reativar, sumido, lento (180+ dias), pós-venda ou genérica.

Saudação: bom dia/tarde/noite pelo horário e nome do contato (ou "pessoal da Empresa" / primeiro nome).

Os modelos ficam no bloco TEMPLATES do arquivo e podem ser editados sem mexer na lógica.

O telefone usado é o do cadastro (clientes.telefone); se vazio, cai para a ligação mais recente com telefone.

5. Configurações e Importação (Blindado)
Leitura dinâmica: o importador encontra o cabeçalho pelo nome ("Código", "Nome", "CNPJ", "Cidade", "Fone") e ignora cabeçalhos repetidos no meio do arquivo (MaxData).

Arquitetura de dados: o Cadastro é a única fonte da verdade (cria clientes e códigos oficiais). O 324 apenas atualiza métricas de venda (faturamento, última compra, vendedor), sem criar duplicados nem sobrescrever código.

Travas de segurança: deduplicação de arquivos por hash (sessão) e alerta de sobrescrita quando o período já possui lançamentos.

Sincronização em lote (Bulk Insert) de 500 em 500.

Transferência de Carteira: move clientes e agendamentos pendentes entre vendedores.

🧠 Regras de Negócio Principais
Integridade de dados (Cadastro × Vendas): o nome do cliente no 324 precisa bater com o Cadastro (por código ou nome normalizado). Se não existir no Cadastro, a venda é ignorada para evitar clientes fantasmas.

Vendedor administrativo (toggle "Incluir admins"): por padrão, vendas e clientes ligados a vendedores com papel = 'administrativo' ficam fora do consolidado "Todo o time" (Cockpit, YoY, MoM, Geo e Heatmap). O toggle Incluir admins, na barra de filtros do Cockpit e da Análise (YoY e MoM), desligado por padrão, inclui esses vendedores no faturamento, projeção, % da meta, ranking, gráfico do Cockpit, Heatmap e Geo. Não afeta Agenda, Clientes, Ligações nem Produtos.

Vendedor inativo: aparece no histórico (MoM, YoY, Heatmap) nos meses em que teve lançamento, mas não entra na operação atual (metas, agenda, seletor "Modo Vendedor").

Projeção Justa: (Realizado / Dias Úteis Decorridos) × Dias Úteis Totais.

Truncagem Justa (MoM): no mês corrente, totais, pedidos, listas e cidades usam a mesma janela 01–diaRef. No mês fechado, cada mês usa o próprio tamanho.

Chave de cliente (vendas): cod:<codigo> quando disponível; fallback norm:<nomeNormalizado>.

Estornos/Ajustes negativos: nunca viram "crescimento"; são tratados como estorno/perda.

Fallback de Cidade: cliente sem cidade ('', _, SEM CIDADE) é agregado em MARABÁ.

Migração entre Vendedores: cliente que comprou com o vendedor A no mês anterior e com o B neste mês aparece como "Migrou p/ B", não como churn.

Ciclo de Recompra: mediana dos intervalos entre compras; alimenta a Agenda.

Ajuste de ERP: diferença entre o total consolidado de lancamentos e a soma dos clientes no período. Deve ser R$ 0,00; o aviso só aparece quando sobra resíduo.

Regras da Agenda e das Ligações
Um cliente, uma tarefa: só a ligação mais recente de cada cliente conta. Registrou uma ligação nova, as anteriores deixam de valer.

Identificação do cliente numa ligação (calc.js → resolverClienteDaLigacao), nesta ordem: código; nome exato; nome sem prefixo numérico ("27.101.855 NOME"); nome sem CPF/CNPJ no fim. Variantes aproximadas só valem se forem únicas no cadastro (nomes repetidos são tratados como ambíguos). A chave final é cli_<id>; se o cliente não estiver no cadastro, usa código ou nome limpo.

Desempate no mesmo dia: vence a ligação criada por último (timestamp embutido no id).

Baixa ao salvar: ao registrar uma ligação nova, os retornos pendentes anteriores do mesmo cliente têm proximo zerado no banco (falha de permissão não bloqueia o salvamento).

Regra de ouro da Agenda: se o cliente já comprou depois do agendamento, a tarefa desaparece da fila.

Telefone na ligação sobrescreve o cadastro: ao salvar uma ligação com telefone preenchido, clientes.telefone é atualizado (somente o telefone; nome e código nunca são alterados pela ligação). Na leitura dos botões WhatsApp, o cadastro tem prioridade; a ligação mais recente com telefone é fallback.

Mensagens de WhatsApp só afirmam o que o sistema sabe: houve contato antes, dias desde o último pedido. Nunca presumem que o cliente pediu, combinou, recebeu ou foi cotado, e nunca citam promoção ou desconto.

🗄️ Banco de Dados e Sincronização
Tabelas principais: filiais, grupos, vendedores, clientes, lancamentos, metas, config, ligacoes, planos_acao, acoes_tratadas, produtos, produtos_mes, comparativo, cidades, vendas_itens, ligacoes_vendas, clientes_importacoes.

Carga: sbFetchAll pagina de 1000 em 1000. A carga de ligacoes é ordenada por id para que a paginação seja estável (sem repetir ou pular registros).

View vendas_itens_mom
Agrega vendas_itens por (filial, período, cliente, vendedor), reduzindo ~10× o volume (ex.: 89k → ~10k linhas) e viabilizando o carregamento no browser.

sql
CREATE OR REPLACE VIEW vendas_itens_mom AS
SELECT filial_id, periodo_ini, periodo_fim, cliente_norm, vendedor_id,
       SUM(valor) AS valor, SUM(qtd) AS qtd,
       MIN(produto_codigo) AS produto_codigo,
       MIN(produto_descricao) AS produto_descricao
FROM vendas_itens
GROUP BY filial_id, periodo_ini, periodo_fim, cliente_norm, vendedor_id;
Constraints relevantes
vendedores.id (uuid) com default gen_random_uuid().

clientes_filial_id_codigo_key: unicidade de (filial_id, codigo) em clientes.

Removida a constraint clientes_filial_nome_unique (nomes podem repetir; o código é o identificador).

Migração de dados (histórico)
Vendedores antigos foram cadastrados como inativos (10 ex-vendedores + 15 administrativos em Marabá), garantindo que 100% dos lancamentos e vendas_itens tenham vendedor identificado. O ajuste de ERP caiu de ~R
275
m
i
l
(
i
n
ı
ˊ
c
i
o
d
o
d
i
a
g
n
o
ˊ
s
t
i
c
o
)
p
a
r
a
R
275mil(in 
ı
ˊ
 ciododiagn 
o
ˊ
 stico)paraR 0,00.

⚡ Otimizações de Performance
Motor do MoM (calc_diagnostico.js): varredura única de vendas_itens_mom, agregação unificada (atual + anterior + global num só passe), somaLancamentosUnificado em uma passada, isoToDay sem alocação de Date, buildContext() memoizado (a assinatura do cache inclui o toggle ui.incluirAdministrativos).

Tela do MoM: cache por (vendedor, mês, cidade, escopo, modo e toggle de admins, via adm=1/0); invalidação automática quando os dados são recarregados ou quando o toggle muda.

Skeleton + render em duas etapas: cards e resumo primeiro, gráfico no frame seguinte.

Sincronização: Bulk Insert em lotes de 500 (de minutos para segundos).

Impressão: imprimirHTML gera página formatada com CSS próprio.

📱 Mobile
Sidebar com overlay escuro e fechamento automático ao trocar de aba.

Cockpit (modo Período): filtros empilham sem scroll horizontal.

MoM: listas e "Resumo de Impacto" em 1 coluna, valores inteiros.

Inteligência Geográfica: tabela vira cards (data-label); gráficos empilham.

Mapa de Calor: coluna do vendedor fixa à esquerda, células compactas.

Modais em tela cheia (bottom-sheet); botões do Modo Foco empilhados em 100% da largura.

🧾 Changelog — 18/12/2026
Área	Mudança
Agenda	Corrigido o retorno antigo que continuava na lista depois de o vendedor registrar a ligação. A fila agora descobre o cliente (código/nome/CPF) antes de remover repetições; antes, ligações antigas sem código e novas com código viravam "clientes diferentes".
Agenda	Desempate de ligações no mesmo dia pelo momento de criação.
Ligações	Ao salvar uma ligação nova, os retornos pendentes anteriores do mesmo cliente são encerrados no banco. KPI "Retornos pendentes" passou a contar um por cliente.
Supabase	Carga de ligacoes ordenada por id (paginação estável).
WhatsApp	Corrigido bug em que o texto da mensagem era só o nome do cliente (o 2º argumento era usado como mensagem). Nova mensagem por vendedor + situação do cliente, sem presumir pedidos ou combinados.
Cliente 360	O botão 👁️ não fazia nada porque o módulo nunca era importado; agora é carregado em main.js. Ligações da ficha usam a mesma identificação do cliente da Agenda; "Nova ligação" fecha a ficha antes de abrir o formulário (evita abrir por trás).
Cliente 360	Selos ABC e RFM, que apareciam vazios (funções existiam mas ninguém as chamava), agora são calculados ao abrir a ficha.
Agenda	Botão Cliente 360 nos modos Lista e Foco. Cliente fora do cadastro fica com o botão cinza e aviso.
Filtros	Toggle Incluir admins na barra de filtros do Cockpit, do YoY e do MoM (padrão desligado). Ligado, os administrativos entram no faturamento, projeção, % da meta, ranking, gráfico do Cockpit, Heatmap e Geo.
MoM	Cache invalidado ao alternar o toggle: buildContext() passou a incluir ui.incluirAdministrativos na assinatura e a chave do cache ganhou adm=1/0.
Ligações	Telefone preenchido na ligação sobrescreve clientes.telefone (somente telefone; nome e código não são alterados). Botões WhatsApp passam a preferir o telefone do cadastro; a ligação mais recente com telefone é fallback.
Arquivos alterados: index.html, js/state.js, js/calc.js, js/calc_diagnostico.js, js/main.js, js/supabase.js, js/whatsapp.js (novo), js/views/painel.js, js/views/analise.js, js/views/agenda.js, js/views/ligacoes.js, js/views/clientes.js, js/views/cliente360.js (novo).

Checklist de validação pós-deploy
Dar um hard refresh (Ctrl+F5): os módulos JS ficam em cache.

Registrar uma ligação com novo retorno para um cliente que estava atrasado na Agenda: ele deve sair da lista de atrasados.

Conferir no Supabase que a ligação antiga ficou com proximo vazio. Se não ficou, revisar a política RLS de UPDATE em ligacoes para o papel vendedor.

Clicar em 👁️ na Agenda (lista e foco), em Clientes e em Cliente 360 > Nova ligação.

Abrir o Zap de um cliente de cada situação (retorno, recompra, sumido) e ler a mensagem.

Alternar o toggle "Incluir admins" no Cockpit, no YoY e no MoM e conferir que os números mudam nos três lugares.

Salvar uma ligação com telefone novo e conferir no cadastro do cliente e no botão Zap (deve usar o número novo).

⚠️ Pontos de Atenção Conhecidos
Cliente fora do cadastro: ligações cujo cliente não é achado no cadastro aparecem na Agenda, mas sem Cliente 360 (botão cinza) e com mensagem de WhatsApp genérica.

Top 5 produtos do Cliente 360 lê a tabela vendas_itens direto; o limite padrão de 1000 linhas por consulta pode deixar o ranking incompleto para clientes com muitos itens. Não validado contra o banco real.

Nomes com apóstrofo (ex.: D'Ávila) podem quebrar o botão Zap na lista da Agenda, porque o nome é inserido direto no onclick.

Modo Foco: observado na leitura do código, mas não validado em uso: depois de salvar uma ligação, a fila é regerada e o índice volta ao início, então itens "pulados" podem reaparecer.

Escopo de filial: se a ligação nova tiver filial diferente da antiga, em escopos filtrados por filial a nova pode ficar fora da visão enquanto a antiga aparece.

Telefones com formatação inconsistente vêm do cadastro (ex.: 9(49) 8132-7975).

Sem testes automatizados no repositório. As correções de 18/12 foram verificadas com scripts descartáveis (dados simulados + DOM simulado).

Pendências mapeadas anteriormente: ~50 nomes fora do Cadastro (CONSUMIDOR etc.) poluem listas do MoM; mobile ainda não validado em Equipe, Clientes, Produtos e Ligações.

🚀 Roadmap Sugerido (novos desenvolvimentos)
Ordenado por retorno esperado. Esforço: P (horas), M (1–3 dias), G (semana+). São sugestões, ainda não implementadas.

Fase 1 — Fechar a base da operação (alto impacto, baixo/médio esforço)
#	Sugestão	Por quê	Esforço
1	Vínculo definitivo ligação → cliente (cliente_id) em ligacoes, com script de preenchimento do histórico	Hoje o vínculo é por código/nome (heurística). Foi a causa raiz do retorno que não saía da fila. Com o id, a regra fica exata e as heurísticas viram só rede de segurança.	M
2	Registrar o resultado do contato em 1 toque na Agenda (atendeu / não atendeu / pediu retorno em X dias / venda / sem interesse), com data de retorno sugerida pelo ciclo do cliente	Reduz o tempo por ligação e padroniza o dado que alimenta toda a fila.	M
3	Registrar automaticamente o envio do Zap como interação do cliente (data, vendedor, tipo de mensagem)	Hoje o sistema não sabe se o vendedor chamou o cliente. Sem isso, o cliente continua "atrasado" mesmo depois do contato por WhatsApp.	P/M
4	Templates de mensagem editáveis em Configurações (por situação, com variáveis), sem mexer no código	O gestor ajusta o tom sem depender de deploy.	M
5	Tela "Clientes fora do cadastro": listar, cadastrar ou associar a um cliente existente	Resolve a pendência dos ~50 nomes e melhora Agenda, Cliente 360 e MoM.	M
6	Corrigir o Modo Foco (manter a posição na fila ao salvar) e o onclick inline (usar data-* e listeners)	Remove dois comportamentos frágeis conhecidos.	P
Fase 2 — Produtividade e gestão do time
#	Sugestão	Por quê	Esforço
7	Prioridade da fila por score (valor/mês × atraso × RFM) em vez de só por tipo	O vendedor liga primeiro para quem mais vale. Hoje o "vale/mês" já aparece, mas não ordena.	M
8	Painel de produtividade de ligações: ligações/dia, contatos efetivos, conversão ligação → venda, tempo médio para atender um retorno vencido, por vendedor	Dá ao gestor base objetiva para cobrar e premiar.	M
9	Metas diárias de contatos por vendedor, com barra de progresso na Agenda	Cria ritmo de trabalho e liga a Agenda ao Cockpit.	P/M
10	Cliente 360 v2: linha do tempo única (compras + ligações + Zaps), gráfico de compras, previsão da próxima compra e alerta de risco	Hoje a ficha é um retrato; o vendedor precisa de uma história.	M
11	Cross-sell no Cliente 360 e na mensagem: sugerir itens que clientes parecidos compram e este cliente não (usa vendas_itens)	Transforma "ligar para repor" em "ligar para vender mais".	G
12	Acesso ao Cliente 360 de todos os pontos de contato: radar do Cockpit, ficha 1:1 e Ligações	Hoje só está em Clientes e Agenda.	P
13	Churn Rate e LTV na Ficha 1:1 (já mapeado)	Fecha a visão de saúde da carteira por vendedor.	M
Fase 3 — Plataforma e escala
#	Sugestão	Por quê	Esforço
14	Testes automatizados (Vitest + jsdom) com os cenários criados em 18/12 (fila sem duplicidade, desempate, identificação de cliente, mensagens, cliques dos botões) + GitHub Actions	O sistema cresce rápido e hoje não tem rede de proteção contra regressão.	M
15	Ambiente de homologação (Cloudflare Pages preview + Supabase de teste) e cache busting nos módulos	Evita testar em produção e o problema de navegador usando JS antigo.	M
16	Revisão das políticas RLS (quem pode atualizar/excluir ligações e clientes) e trilha de auditoria de alterações (quem baixou/editou)	A baixa automática de retornos depende de permissão de UPDATE; auditoria dá rastreabilidade.	M
17	PWA com cache offline e notificações de retorno do dia para o vendedor externo	Quem está na rua tem sinal ruim; avisar "você tem 8 retornos hoje" aumenta a disciplina.	G
18	Monitoramento de erros (ex.: Sentry) e log de falhas silenciosas (como a do botão 360, que não mostrava erro)	Descobrir o problema antes do vendedor reclamar.	P
19	Importação automática MaxData → Supabase (hoje por planilhas manuais)	Elimina etapa manual e deixa a Agenda sempre atualizada com as compras do dia.	G
20	Auto Center (multi-negócio): tipo de filial + OS + natureza de receita (peça/serviço/pneu), aguardando a amostra do relatório de OS do MaxData (já mapeado)	Expansão do modelo para outro negócio do grupo.	G
21	Envio por WhatsApp Business API (campanhas em lote, resposta registrada automaticamente)	Escala a abordagem e mede resposta. Exige avaliar custo, opt-in e regras da plataforma antes.	G
Ideia de medição (liga tudo)
Criar um indicador simples e permanente: "% de retornos vencidos resolvidos em até 2 dias", por vendedor e geral. É o termômetro de que a Agenda, o Cliente 360 e as mensagens estão funcionando.

Última atualização: 18/12/2026
Status: Operacional. Correções de 18/12 (Agenda, Ligações, WhatsApp, Cliente 360, filtro de administrativos, telefone na ligação e cache do MoM) prontas para deploy e validação em produção.