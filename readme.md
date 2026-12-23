# Alta Fix — Copiloto Comercial B2B

Plataforma de gestão comercial desenhada sob medida para a distribuidora de autopeças. O sistema responde a três perguntas em segundos: **Como estamos? Onde está o problema? O que fazer agora?**

O foco é a **ação prática**: diagnóstico de perda e ganho de carteira, inteligência geográfica, análise comercial de produtos (mix, curva e cross-sell), relatórios executivos em PDF, reuniões 1:1 com zero scroll e uma fila de trabalho diária para o time de vendas (Agenda, Cliente 360, Produto 360 e WhatsApp contextual).

---

## 🏗️ Arquitetura e Tecnologias

- **Frontend:** HTML5, CSS3 (Design System próprio, Mobile-First) e JavaScript Vanilla (ES6 Modules, sem build).
- **Backend/Auth:** Supabase (PostgreSQL + Auth + RLS).
- **Hospedagem:** Cloudflare Pages (`altafix.pages.dev`).
- **Gráficos:** Chart.js.
- **Importação:** SheetJS (XLSX) com leitura assíncrona, mapeamento dinâmico de colunas e cruzamento de dados (324 vendas, Cadastro de clientes, 331 de produtos).
- **Integração:** WhatsApp via `wa.me` (mensagem pré-preenchida, o vendedor revisa e envia) e relatórios para impressão/PDF.

---

## 📁 Estrutura de Pastas

```text
├── index.html                 # Estrutura principal (views, modais fixos e crédito de autoria)
├── css/
│   └── style.css              # Design System, responsividade e animações
├── img/
│   └── logo.png
└── js/
    ├── main.js                # Bootstrap, Auth, navegação, filtros globais e funções globais (window._*)
    ├── state.js               # Estado global (state, ui, session) + flag incluirAdministrativos
    ├── utils.js               # Helpers (formatadores, normalização de nomes, toast, modais, abrirWhatsApp)
    ├── calc.js                # Regras de negócio (metas, projeções, dias úteis, ABC/RFM, identificação de cliente)
    ├── calc_diagnostico.js    # Motor do MoM (truncagem, agregações, migração, cache com toggle admin)
    ├── supabase.js            # Comunicação e sincronização (paginação ordenada estável, Bulk Insert)
    ├── importer.js            # Parsing das planilhas 324/Cadastro e travas de segurança
    ├── whatsapp.js            # Mensagem de abordagem por vendedor + situação do cliente
    └── views/
        ├── painel.js          # Cockpit (Macro), Relatório Matinal e impressão (rodapé com crédito)
        ├── agenda.js          # Fila de trabalho (Retornos, Recompra, Reativar, Modo Foco)
        ├── cliente360.js      # Ficha 360 do cliente (modal + ficha impressa com MoM/Retomada justa)
        ├── ligacoes.js        # Histórico e cadastro de ligações (atualiza telefone do cadastro)
        ├── equipe.js          # Ficha 1:1 do vendedor (Movimentação, Diário)
        ├── clientes.js        # CRM tático (Busca Universal, Ordenação, Variação, Cliente 360)
        ├── produtos.js        # Análise Comercial de Produtos (Ranking, Mix, Alertas, Produto 360, filtro de período)
        ├── produtos_import.js # Importação do relatório 331 (Cód. Interno + Cód. Fabricante)
        ├── analise.js         # Diagnóstico (YoY, MoM, Geo, Heatmap, PDF)
        ├── diagnostico.js     # Gráfico/tela do diagnóstico MoM (waterfall)
        └── config.js          # Importação, Metas, Vendedores e Transferência de Carteira
🖥️ Principais Funcionalidades
1. Cockpit (Macro)
KPIs de ritmo (Faturado, Falta, Projeção, Precisa/Dia) calculados com base nos dias úteis reais do calendário.

Filtros por Mês ou Período customizado e toggle Incluir admins (padrão desligado).

Radar de "Atenção Agora" com botões de ação rápida (Ligar / WhatsApp) para vendedores e clientes críticos.

Relatório Matinal em texto pronto para colar no WhatsApp do time.

2. Análise & Performance (Centro de Inteligência)
YoY (Ano contra Ano): comparação histórica com leitura de crescimento; inclui vendedores inativos com histórico; trata base 2025 = 0 com o selo "SEM BASE 2025"; respeita o toggle Incluir admins.

MoM (Mês vs Mês) — "Por que caiu?"

Régua única de truncagem (01–diaRef) para totais, pedidos, listas e cidades.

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

Inteligência Geográfica: Top 10 cidades (por maior impacto atual/anterior), evolução Top 3, tabela Risco × Oportunidade, filtros de período (Mês/Trimestre/Semestre/Ano) e cidade. Cidade vazia cai em MARABÁ. Respeita o toggle Incluir admins.

Mapa de Calor: matriz Vendedor × Mês, respeitando escopo/modo vendedor e incluindo inativos com venda no ano; respeita o toggle Incluir admins.

Performance: cache de resultados do MoM, skeleton loading e render em duas etapas.

3. Produtos (Análise Comercial)
Substitui a antiga visão de catálogo/estoque por uma ferramenta comercial baseada no cruzamento do relatório 331 (Listagem de Produtos) com as vendas do 324 (vendas_itens). Estoque, mínimo e prateleira ficam no MaxData.

Filtro de período: Meses, Trimestres, Semestres, Semanas (atual + 5 anteriores) e Período personalizado (date picker). A comparação (anterior, MoM, alertas) é automática contra o período anterior equivalente.

Importação 331: aceita o 331 com Código Interno (obrigatório) e, opcionalmente, o 331 com Código de Fabricante. Ignora timbre, cabeçalhos repetidos e rodapé. Produtos ausentes no novo arquivo são marcados ativo = false.

KPIs clicáveis: Faturamento no período, Vendidos no período, Top Produto (abre o Produto 360), Curva A Comercial (80% da receita) e Pararam de vender.

Mix por Grupo (Família) e Mix por Fabricante: barras clicáveis que filtram o ranking (destaque escuro com ✓, botão limpar e rolagem automática).

Alertas de Mix: Cairam no período, Pararam de vender, Cresceram e Concentrados em 1 cliente (≥ 80% do faturamento em um cliente).

Ranking Comercial: Curva ABC comercial (A ≤ 80%, B ≤ 95%, C resto), código interno, código de fabricante, descrição, grupo, fabricante, qtd, faturamento, nº de clientes, variação vs período anterior e status. Chips rápidos com contagem contextual (respeitam busca/grupo/fabricante), filtros de grupo/fabricante, ordenação clicável e paginação de 50 em 50 (barra única quando há só 1 página).

Produto 360 (modal):

KPIs do produto (período atual, período anterior, variação, clientes no histórico).

Evolução adaptativa ao tipo de período: mês → 6 meses; semana → 8 semanas; trimestre → 4 trimestres; semestre → 4 semestres; custom → 6 meses. Mostra valor (R$) e quantidade vendida (un.) por barra.

Top clientes, quem comprava e parou (60+ dias) e oportunidade de cross-sell (ativos que nunca compraram o item), com ações 💬 WhatsApp / 📞 Ligar / 👁️ Cliente 360.

4. Equipe (Ficha 1:1)
Layout de 3 colunas (zero scroll) otimizado para reuniões frente a frente.

Diagnóstico MoM individual, alertas de dependência e movimentação da carteira (Top 5 perdidos / novos / reativados).

Diário de Bordo sincronizado na nuvem e botão "Gerar Resumo" para enviar o combinado via WhatsApp.

Impressão da Ficha 1:1 com tabela "Movimentação da Carteira".

5. Clientes, Agenda, Ligações e Cliente 360
Clientes: busca universal (nome, código, CNPJ ou cidade, ignorando acentos), filtros por variação de mês, ordenação clicável e, em cada linha, os botões Cliente 360 (👁️), WhatsApp e Ligar.

Agenda (Operação): fila de trabalho com quatro tipos de tarefa:

Retorno atrasado / Retorno hoje: ligação mais recente do cliente com "próximo contato" vencido ou de hoje.

Hora da recompra: cliente dentro do ciclo de recompra.

Reativar / Sumidos: cliente muito além do ciclo.

Modo Lista e Modo Foco, impressão da lista filtrada.

Em ambos os modos: 👁️ Cliente 360, Zap e Ligar.

Ligações: histórico e cadastro (status: Prospecção, Retornar, Aguardando, Venda, Sem interesse). KPI "Retornos pendentes" conta um por cliente. Ao registrar venda sem próximo contato, agenda retorno automático pelo ciclo de recompra. Telefone preenchido na ligação sobrescreve o telefone do cadastro (somente telefone; nome e código não são alterados).

Cliente 360 (modal + ficha impressa):

Perfil: última compra, valor total, nº de compras, ticket médio, média mensal, telefone, selos de situação/ABC/RFM.

Últimos 5 meses: janela de calendário até o último mês com compra, mostrando meses zerados e a quantidade vendida (peças). Carregado sob demanda no Supabase (vendas_itens_mom) com fallback local, e rateio proporcional de períodos multi-dia.

MoM × Retomada: quando o último mês com compra é o mês corrente em andamento, aplica a truncagem justa (compara a mesma janela 01–diaRef nos dois meses, ex.: MoM (01–23)). Quando houve pausa (meses zerados no meio), mostra Retomada com o tempo parado, o intervalo exato e a comparação com a última compra anterior.

Top 5 produtos: via view agregada vendas_itens_produto_cliente_mom com paginação estável, exibindo quantidade e faturamento.

Relacionamento: últimas ligações (com status amigável) e observações.

Ficha impressa: nome do cliente no título, selos, resumo de 5 indicadores, linha de MoM/Retomada, Últimos 5 meses (Mês · Peças (un.) · Faturamento), Top 5 produtos, Últimos 3 contatos (Data · Status · Próximo contato · Observação) e rodapé com crédito de autoria.

WhatsApp contextual (whatsapp.js): botões "Zap" abrem o WhatsApp com mensagem pronta, montada a partir de:

Quem envia: vendedor logado; se for diretor, o "Modo: vendedor" escolhido; senão, o responsável pela carteira.

Situação do cliente: retorno, retorno atrasado, recompra, reativar, sumido, lento (180+ dias), pós-venda ou genérica.

Saudação: bom dia/tarde/noite pelo horário e nome do contato.

O telefone usado é o do cadastro (clientes.telefone); se vazio, cai para a ligação mais recente com telefone.

6. Configurações e Importação (Blindado)
Leitura dinâmica: cabeçalho encontrado pelo nome e cabeçalhos repetidos ignorados (MaxData).

Arquitetura de dados: Cadastro é a única fonte da verdade para clientes e códigos; o 324 atualiza métricas de venda sem criar duplicados.

Travas de segurança: deduplicação por hash e alerta de sobrescrita.

Sincronização em lote (Bulk Insert de 500 em 500).

Transferência de Carteira: move clientes e agendamentos pendentes entre vendedores.

🧠 Regras de Negócio Principais
Integridade de dados (Cadastro × Vendas): o nome do cliente no 324 precisa bater com o Cadastro (código ou nome normalizado). Se não existir, a venda é ignorada.

Vendedor administrativo (toggle "Incluir admins"): por padrão, vendas ligadas a papel = 'administrativo' ficam fora do consolidado "Todo o time". O toggle, desligado por padrão, inclui esses vendedores em Cockpit, YoY, MoM, Geo, Heatmap e Produtos. Não afeta Agenda, Clientes, Ligações.

Vendedor inativo: aparece no histórico nos meses em que teve lançamento, mas não entra na operação atual.

Projeção Justa: (Realizado / Dias Úteis Decorridos) × Dias Úteis Totais.

Truncagem Justa (MoM e Cliente 360): no mês corrente, comparações usam a mesma janela 01–diaRef nos dois meses; meses fechados usam o mês cheio.

Chave de cliente (vendas): cod:<codigo> quando disponível; fallback norm:<nomeNormalizado>.

Estornos/Ajustes negativos: nunca viram "crescimento".

Fallback de Cidade: cliente sem cidade é agregado em MARABÁ.

Migração entre Vendedores: cliente que comprou com A no mês anterior e B neste mês aparece como "Migrou p/ B".

Ciclo de Recompra: mediana dos intervalos entre compras; alimenta a Agenda.

Ajuste de ERP: diferença entre o total de lancamentos e a soma dos clientes no período; deve ser R$ 0,00.

Produtos (331 × 324): o código interno do 331 é a chave oficial e casa com produto_codigo; o código de fabricante é atributo secundário. Produtos vendidos sem cadastro 331 aparecem com selo próprio.

Curva ABC Comercial (Produtos): calculada sobre o faturamento do período (A = até 80%, B = até 95%, C = resto).

Regras da Agenda e das Ligações
Um cliente, uma tarefa: só a ligação mais recente conta.

Identificação do cliente numa ligação (calc.js → resolverClienteDaLigacao): código; nome exato; nome sem prefixo numérico; nome sem CPF/CNPJ. Variantes aproximadas só valem se únicas.

Desempate no mesmo dia: vence a ligação criada por último.

Baixa ao salvar: retornos pendentes anteriores do mesmo cliente têm proximo zerado no banco.

Regra de ouro da Agenda: se o cliente já comprou depois do agendamento, a tarefa desaparece da fila.

Telefone na ligação sobrescreve o cadastro: somente o telefone; nome e código nunca são alterados. Na leitura, o cadastro tem prioridade.

Mensagens de WhatsApp só afirmam o que o sistema sabe.

🗄️ Banco de Dados e Sincronização
Tabelas principais: filiais, grupos, vendedores, clientes, lancamentos, metas, config, ligacoes, planos_acao, acoes_tratadas, produtos, produtos_cadastro, produtos_mes, comparativo, cidades, vendas_itens, ligacoes_vendas, clientes_importacoes.

Carga e paginação estável: sbFetchAll pagina de 1000 em 1000 com ordenação multi-coluna (desempate único). Tabelas grandes usam chaves de desempate:

vendas_itens_mom: periodo_fim desc, periodo_ini desc, filial_id, cliente_norm, vendedor_id

lancamentos: data desc, id

clientes_importacoes: periodo_fim desc, periodo_ini desc, filial_id, cliente_norm

produtos_mes: mes desc, filial_id, codigo

Tabela produtos_cadastro (global)
sql
CREATE TABLE IF NOT EXISTS produtos_cadastro (
  codigo_interno    text PRIMARY KEY,
  codigo_fabricante text,
  descricao         text NOT NULL,
  unidade           text,
  fabricante        text,
  grupo             text,
  ativo             boolean DEFAULT true,
  atualizado_em     timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_produtos_cadastro_grupo ON produtos_cadastro (grupo);
CREATE INDEX IF NOT EXISTS idx_produtos_cadastro_fabricante ON produtos_cadastro (fabricante);
ALTER TABLE produtos_cadastro DISABLE ROW LEVEL SECURITY;
View vendas_itens_mom
sql
CREATE OR REPLACE VIEW vendas_itens_mom AS
SELECT filial_id, periodo_ini, periodo_fim, cliente_norm, vendedor_id,
       SUM(valor) AS valor, SUM(qtd) AS qtd,
       MIN(produto_codigo) AS produto_codigo,
       MIN(produto_descricao) AS produto_descricao
FROM vendas_itens
GROUP BY filial_id, periodo_ini, periodo_fim, cliente_norm, vendedor_id;
View vendas_itens_produto_cliente_mom
sql
CREATE OR REPLACE VIEW vendas_itens_produto_cliente_mom AS
SELECT filial_id, periodo_ini, periodo_fim, produto_codigo, cliente_norm, vendedor_id,
       MAX(produto_descricao) AS produto_descricao,
       SUM(valor) AS valor, SUM(qtd) AS qtd
FROM vendas_itens
GROUP BY filial_id, periodo_ini, periodo_fim, produto_codigo, cliente_norm, vendedor_id;
Constraints relevantes
vendedores.id (uuid) com default gen_random_uuid().

clientes_filial_id_codigo_key: unicidade de (filial_id, codigo) em clientes.

Removida clientes_filial_nome_unique.

produtos_cadastro.codigo_interno (PK global).

Migração de dados (histórico)
Vendedores antigos foram cadastrados como inativos (10 ex-vendedores + 15 administrativos em Marabá), garantindo que 100% dos lancamentos e vendas_itens tenham vendedor identificado.

⚡ Otimizações de Performance
Paginação estável (supabase.js): ordenação multi-coluna com desempate único evita perda/duplicação de linhas entre páginas paralelas de 1.000 registros (corrigiu o falso ajuste de ERP).

Motor do MoM (calc_diagnostico.js): varredura única, agregação unificada, isoToDay sem alocação de Date, buildContext() memoizado com toggle admin.

Tela do MoM: cache por (vendedor, mês, cidade, escopo, modo e adm adm=1/0).

Aba Produtos: busca apenas count exato de ativos e metadados dos códigos vendidos no período/anterior (lotes paralelos de 200, cache em memória) + paginação na view de vendas.

Cliente 360: “Últimos 5 meses” e Top 5 carregados sob demanda no Supabase com cache curto por cliente (C360_MESES_TTL = 60s) e fallback local; paginação estável na view.

Skeleton + render em duas etapas; Bulk Insert de 500; imprimirHTML com CSS próprio.

📱 Mobile
Sidebar com overlay; Cockpit (Período) sem scroll horizontal; MoM em 1 coluna.

Geo vira cards; Heatmap com coluna do vendedor fixa.

Produtos: KPIs empilham; barras do Mix encurtam; Produto 360 ocupa 100% da largura e empilha os botões de ação por cliente.

Cliente 360: modal empilha em 1 coluna; ficha impressa em tabelas simples.

🧾 Changelog
23/12/2026 — Cliente 360 (Top 5 paginado, ficha reformulada, MoM justo) e crédito de autoria
Área	Mudança
Cliente 360	Top 5 produtos passa a ler da view agregada vendas_itens_produto_cliente_mom com paginação estável; acabou o risco de corte em 1.000 linhas.
Cliente 360	“Últimos 5 meses” e Top 5 carregados sob demanda no Supabase (com cache curto e fallback local), evitando seção em branco quando state.vendasItens não estava carregado.
Cliente 360	Quantidade vendida (Peças (un.)) exibida nos Últimos 5 meses, no Top 5, no modal e na ficha impressa.
Cliente 360	Ficha impressa reformulada: nome do cliente no título, selos (situação/ABC/RFM), resumo de 5 indicadores, janela de 5 meses de calendário (meses zerados incluídos), MoM × Retomada, Top 5 produtos e Últimos 3 contatos (Data · Status · Próximo contato · Observação).
Cliente 360	Truncagem justa no MoM/Retomada: quando o último mês com compra é o mês corrente em andamento, compara a mesma janela 01–diaRef nos dois meses (MoM (01–23)), evitando queda artificial; meses fechados continuam cheio vs cheio.
Cliente 360	Texto de Retomada detalhado quando houve pausa: meses sem comprar, intervalo exato e comparação com a última compra anterior.
Geral	Crédito “Desenvolvido por Eric Paiva” no rodapé da sidebar, na tela de login e no rodapé de todas as impressões (imprimirHTML).
Arquivos alterados em 23/12: js/views/cliente360.js, js/views/painel.js, index.html.

22/12/2026 — Filtro de período na aba Produtos e evolução adaptativa
Área	Mudança
Produtos	Filtro de período na aba Produtos: Meses, Trimestres, Semestres, Semanas (atual + 5 anteriores) e Período personalizado (date picker). Comparação automática contra o período anterior equivalente.
Produtos	Textos dinâmicos nos KPIs, alertas e Produto 360 (NO TRIMESTRE, NA SEMANA, SEMANA ANTERIOR, etc.).
Produtos	Evolução adaptativa no Produto 360 (mês → 6 meses; semana → 8 semanas; trimestre → 4 trimestres; semestre → 4 semestres) com valor e quantidade vendida.
Produtos	Chips do Ranking com contagem contextual (respeitam busca/grupo/fabricante); paginação única quando há só 1 página.
Arquivos alterados em 22/12: js/views/produtos.js.

21/12/2026 — Aba Produtos Comercial, Importação 331 e Estabilidade de Paginação
Área	Mudança
Produtos	Nova aba Produtos 100% comercial (base 331 × 324): KPIs clicáveis, Mix clicável por Grupo/Fabricante, Alertas de Mix, Ranking Comercial com Curva ABC, Produto 360 com evolução, top clientes, quem parou e cross-sell.
Produtos	Importação produtos_import.js para o 331 (Cód. Interno obrigatório + Cód. Fabricante opcional), ignorando timbre/rodapé e inativando produtos ausentes.
Banco	Tabela global produtos_cadastro e view vendas_itens_produto_cliente_mom.
Supabase	Paginação estável: sbFetchAll com múltiplas colunas de ordenação (aplicarOrder) e desempate único nas tabelas grandes. Corrigiu o falso ajuste de ERP (R$ 10.474,82) ao importar dias novos.
Arquivos alterados em 21/12: js/supabase.js, js/views/produtos.js, js/views/produtos_import.js (novo), SQL de produtos_cadastro e vendas_itens_produto_cliente_mom.

18/12/2026 — Agenda, Ligações, WhatsApp, Cliente 360, Toggle Admins e Telefone
Área	Mudança
Agenda	Correção do retorno antigo que continuava na fila; identificação do cliente antes de remover repetições; desempate no mesmo dia por timestamp.
Ligações	Baixa de retornos anteriores ao salvar; KPI de retornos pendentes um por cliente; telefone da ligação sobrescreve o cadastro (somente telefone).
Supabase	Carga de ligacoes ordenada por id.
WhatsApp	Mensagem por vendedor + situação do cliente.
Cliente 360	Módulo carregado no main.js; botão 👁️ funcionando na Agenda/Clientes; selos ABC/RFM calculados ao abrir.
Filtros	Toggle Incluir admins no Cockpit, YoY e MoM; cache do MoM invalidado ao alternar.
Arquivos alterados em 18/12: index.html, js/state.js, js/calc.js, js/calc_diagnostico.js, js/main.js, js/supabase.js, js/whatsapp.js (novo), js/views/painel.js, js/views/analise.js, js/views/agenda.js, js/views/ligacoes.js, js/views/clientes.js, js/views/cliente360.js (novo).

Checklist de validação pós-deploy
Hard refresh (Ctrl+F5) para limpar cache dos módulos.

MoM: conferir *Inclui R$ 0,00 em ajustes de ERP e totais batendo com lancamentos.

Toggle "Incluir admins": alternar no Cockpit, YoY e MoM e confirmar que os números mudam.

Produtos: Grupo/Fabricante preenchidos; clicar no Mix filtra o Ranking; chips refletem a busca; Produto 360 abre sem scroll horizontal.

Cliente 360: abrir um cliente com histórico; conferir Últimos 5 meses (com Peças (un.) e meses zerados), MoM/Retomada truncado no mês atual, Top 5 produtos e ficha impressa com nome, selos, resumo, Top 5 e Últimos 3 contatos.

Crédito: “Desenvolvido por Eric Paiva” na sidebar, na tela de login e no rodapé das impressões.

Ligações/Agenda: salvar ligação com telefone novo, conferir atualização no cadastro e que o retorno antigo sai da fila.

⚠️ Pontos de Atenção Conhecidos
Cliente fora do cadastro: ligações sem cliente no cadastro aparecem na Agenda, mas sem Cliente 360 (botão cinza) e com WhatsApp genérico.

Catálogo 331 grande (~27 mil itens): a maioria não vende no mês; a aba Produtos foca em quem vendeu/parou e mostra a base total no hint.

Nomes com apóstrofo (ex.: D'Ávila) no onclick inline da Agenda ainda são um risco; no Produto 360 já usamos delegação por data-*.

Modo Foco: depois de salvar uma ligação, a fila é regerada e o índice volta ao início.

Escopo de filial: ligação nova com filial diferente da antiga pode ficar fora da visão em escopos filtrados.

Telefones com formatação inconsistente vêm do cadastro (ex.: 9(49) 8132-7975).

RLS de produtos_cadastro: desabilitado para permitir o upsert na importação 331 (catálogo público de produtos). Reativar exigiria policies para authenticated.

Sem testes automatizados no repositório. As entregas foram validadas com scripts SQL e testes manuais em tela.

🚀 Roadmap Sugerido (novos desenvolvimentos)
Fase 1 — Fechar a base da operação
#	Sugestão	Por quê	Esforço
1	Vínculo definitivo ligação → cliente (cliente_id) em ligacoes	Elimina heurística de código/nome.	M
2	Registrar resultado do contato em 1 toque na Agenda	Reduz tempo por ligação e padroniza o dado.	M
3	Registrar automaticamente o envio do Zap como interação	O sistema passa a saber que houve contato pelo WhatsApp.	P/M
4	Templates de mensagem editáveis em Configurações	Ajuste sem deploy.	M
5	Tela "Clientes fora do cadastro"	Resolve os ~50 nomes que poluem listas.	M
6	Corrigir o Modo Foco e remover onclick inline	Remove comportamentos frágeis.	P
Fase 2 — Produtividade e gestão do time
#	Sugestão	Por quê	Esforço
7	Prioridade da fila por score (valor/mês × atraso × RFM)	O vendedor liga primeiro para quem mais vale.	M
8	Painel de produtividade de ligações	Base objetiva para cobrar e premiar.	M
9	Metas diárias de contatos na Agenda	Cria ritmo e conecta Agenda ao Cockpit.	P/M
10	Cliente 360 v2: gráfico de compras, previsão de próxima compra e alerta de risco	Dá ao vendedor uma história, não só um retrato.	M
11	Cross-sell no Cliente 360 (espelhando o Produto 360)	Transforma “ligar para repor” em “ligar para vender mais”.	M
12	Churn Rate e LTV na Ficha 1:1	Fecha a visão de saúde por vendedor.	M
Fase 3 — Plataforma e escala
#	Sugestão	Por quê	Esforço
13	Testes automatizados (Vitest + jsdom) e GitHub Actions	Proteção contra regressão.	M
14	Ambiente de homologação e cache busting	Evita testar em produção e cache antigo.	M
15	Revisão de RLS + trilha de auditoria	Rastreabilidade de quem baixou/editou.	M
16	PWA com cache offline e notificações de retorno	Vendedor externo com sinal ruim.	G
17	Monitoramento de erros	Descobrir o problema antes do vendedor.	P
18	Importação automática MaxData → Supabase (incluindo 331)	Elimina planilhas manuais.	G
19	Auto Center (multi-negócio) — aguardando relatório de OS	Expansão do modelo.	G
20	WhatsApp Business API para campanhas em lote	Escala a abordagem; exige avaliar custo e opt-in.	G
Ideia de medição
Manter indicadores permanentes: “% de retornos vencidos resolvidos em até 2 dias” e “% do faturamento em produtos Curva A”, por vendedor e geral.

Última atualização: 23/12/2026
Status: Operacional. Aba Produtos comercial com filtro de período, Cliente 360 com Top 5 paginado, ficha reformulada e MoM/Retomada com truncagem justa; crédito de autoria aplicado; ajuste de ERP em R$ 0,00.

