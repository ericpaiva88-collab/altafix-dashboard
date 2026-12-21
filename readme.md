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
├── index.html                 # Estrutura principal (todas as views e modais fixos)
├── css/
│   └── style.css              # Design System, responsividade e animações
├── img/
│   └── logo.png
└── js/
    ├── main.js                # Bootstrap, Auth, navegação, filtros globais e funções globais (window._*)
    ├── state.js               # Estado global (state, ui, session) + flag incluirAdministrativos
    ├── utils.js               # Helpers (formatadores, normalização de nomes, toast, modais, abrirWhatsApp)
    ├── calc.js                # Regras de negócio (metas, projeções, dias úteis, ABC/RFM,
    │                          #   identificação de cliente nas ligações)
    ├── calc_diagnostico.js    # Motor do MoM (truncagem, agregações, migração, cache com toggle admin)
    ├── supabase.js            # Comunicação e sincronização (paginação ordenada estável, Bulk Insert)
    ├── importer.js            # Parsing das planilhas 324/Cadastro e travas de segurança
    ├── whatsapp.js            # Mensagem de abordagem por vendedor + situação do cliente
    └── views/
        ├── painel.js          # Cockpit (Macro), Relatório Matinal e impressão
        ├── agenda.js          # Fila de trabalho (Retornos, Recompra, Reativar, Modo Foco)
        ├── cliente360.js      # Ficha 360 do cliente (modal)
        ├── ligacoes.js        # Histórico e cadastro de ligações (atualiza telefone do cadastro)
        ├── equipe.js          # Ficha 1:1 do vendedor (Movimentação, Diário)
        ├── clientes.js        # CRM tático (Busca Universal, Ordenação, Variação, Cliente 360)
        ├── produtos.js        # Análise Comercial de Produtos (Ranking, Mix, Alertas, Produto 360)
        ├── produtos_import.js # Importação do relatório 331 (Cód. Interno + Cód. Fabricante)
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

3. Produtos (Análise Comercial)
Substitui a antiga visão de catálogo/estoque por uma ferramenta comercial baseada no cruzamento do relatório 331 (Listagem de Produtos) com as vendas do 324 (vendas_itens). Estoque, mínimo e prateleira ficam no MaxData e não entram no sistema.

Importação 331: aceita o 331 com Código Interno (obrigatório) e, opcionalmente, o 331 com Código de Fabricante (enriquece codigo_fabricante casando por descrição/ordem). Ignora timbre, cabeçalhos repetidos e rodapé Maxdata/Pág.:. Produtos que saem do 331 são marcados como ativo = false (preserva histórico).

KPIs clicáveis: Faturamento no mês, Vendidos no mês, Top Produto (abre o Produto 360), Curva A Comercial (80% da receita, filtra ao clicar) e Pararam de vender (faturavam antes e zeraram).

Mix por Grupo (Família) e Mix por Fabricante: barras proporcionais ao faturamento. Clicar na barra filtra a tabela (destaque escuro com ✓, botão "limpar" no cabeçalho e rolagem automática até o ranking).

Alertas de Mix: Cairam no mês, Pararam de vender, Cresceram e Concentrados em 1 cliente (≥ 80% do faturamento do item em um único cliente).

Ranking Comercial: Curva ABC comercial (A ≤ 80%, B ≤ 95%, C resto), código interno, código de fabricante, descrição, grupo, fabricante, qtd, faturamento, nº de clientes, variação vs. mês anterior e status. Filtros rápidos por chips (Todos, Curva A, Top 50, Cresceram, Cairam, Pararam, Novos, Concentrados, 2+ clientes), filtros de grupo/fabricante, ordenação clicável e paginação de 50 em 50.

Produto 360 (modal):

KPIs do produto (mês atual, mês anterior, variação e clientes no histórico).

Evolução dos últimos 6 meses em barras CSS.

Top clientes do produto.

Compravam e pararam (60+ dias sem compra).

Oportunidade de cross-sell: clientes ativos da carteira (< 90 dias) que nunca compraram aquele produto.

Ações diretas em cada cliente: 💬 WhatsApp, 📞 Ligar e 👁️ Cliente 360.

Respeita escopo/filial, Modo Vendedor e o toggle Incluir admins (padrão: ocultar administrativos).

4. Equipe (Ficha 1:1)
Layout de 3 colunas (zero scroll) otimizado para reuniões frente a frente.

Diagnóstico MoM individual, alertas de dependência e movimentação da carteira (Top 5 perdidos / novos / reativados).

Diário de Bordo sincronizado na nuvem e botão "Gerar Resumo" para enviar o combinado via WhatsApp.

Impressão da Ficha 1:1 com tabela "Movimentação da Carteira".

5. Clientes, Agenda, Ligações e Cliente 360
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

6. Configurações e Importação (Blindado)
Leitura dinâmica: o importador encontra o cabeçalho pelo nome ("Código", "Nome", "CNPJ", "Cidade", "Fone") e ignora cabeçalhos repetidos no meio do arquivo (MaxData).

Arquitetura de dados: o Cadastro é a única fonte da verdade (cria clientes e códigos oficiais). O 324 apenas atualiza métricas de venda (faturamento, última compra, vendedor), sem criar duplicados nem sobrescrever código.

Travas de segurança: deduplicação de arquivos por hash (sessão) e alerta de sobrescrita quando o período já possui lançamentos.

Sincronização em lote (Bulk Insert) de 500 em 500.

Transferência de Carteira: move clientes e agendamentos pendentes entre vendedores.

🧠 Regras de Negócio Principais
Integridade de dados (Cadastro × Vendas): o nome do cliente no 324 precisa bater com o Cadastro (por código ou nome normalizado). Se não existir no Cadastro, a venda é ignorada para evitar clientes fantasmas.

Vendedor administrativo (toggle "Incluir admins"): por padrão, vendas e clientes ligados a vendedores com papel = 'administrativo' ficam fora do consolidado "Todo o time" (Cockpit, YoY, MoM, Geo, Heatmap e Produtos). O toggle Incluir admins, na barra de filtros do Cockpit e da Análise (YoY e MoM), desligado por padrão, inclui esses vendedores no faturamento, projeção, % da meta, ranking, gráfico do Cockpit, Heatmap e Geo. Não afeta Agenda, Clientes, Ligações.

Vendedor inativo: aparece no histórico (MoM, YoY, Heatmap) nos meses em que teve lançamento, mas não entra na operação atual (metas, agenda, seletor "Modo Vendedor").

Projeção Justa: (Realizado / Dias Úteis Decorridos) × Dias Úteis Totais.

Truncagem Justa (MoM): no mês corrente, totais, pedidos, listas e cidades usam a mesma janela 01–diaRef. No mês fechado, cada mês usa o próprio tamanho.

Chave de cliente (vendas): cod:<codigo> quando disponível; fallback norm:<nomeNormalizado>.

Estornos/Ajustes negativos: nunca viram "crescimento"; são tratados como estorno/perda.

Fallback de Cidade: cliente sem cidade ('', _, SEM CIDADE) é agregado em MARABÁ.

Migração entre Vendedores: cliente que comprou com o vendedor A no mês anterior e com o B neste mês aparece como "Migrou p/ B", não como churn.

Ciclo de Recompra: mediana dos intervalos entre compras; alimenta a Agenda.

Ajuste de ERP: diferença entre o total consolidado de lancamentos e a soma dos clientes no período. Deve ser R$ 0,00; o aviso só aparece quando sobra resíduo.

Produtos (331 × 324): o código interno do 331 é a chave oficial e casa com produto_codigo em vendas_itens. O código de fabricante é atributo secundário de busca (pode repetir ou ser vazio). Produtos vendidos sem cadastro 331 aparecem com selo "Sem cadastro 331" para não perder faturamento.

Curva ABC Comercial (Produtos): calculada sobre o faturamento do mês (A = até 80% acumulado, B = até 95%, C = restante), diferente da curva de estoque do MaxData.

Regras da Agenda e das Ligações
Um cliente, uma tarefa: só a ligação mais recente de cada cliente conta. Registrou uma ligação nova, as anteriores deixam de valer.

Identificação do cliente numa ligação (calc.js → resolverClienteDaLigacao), nesta ordem: código; nome exato; nome sem prefixo numérico ("27.101.855 NOME"); nome sem CPF/CNPJ no fim. Variantes aproximadas só valem se forem únicas no cadastro (nomes repetidos são tratados como ambíguos). A chave final é cli_<id>; se o cliente não estiver no cadastro, usa código ou nome limpo.

Desempate no mesmo dia: vence a ligação criada por último (timestamp embutido no id).

Baixa ao salvar: ao registrar uma ligação nova, os retornos pendentes anteriores do mesmo cliente têm proximo zerado no banco (falha de permissão não bloqueia o salvamento).

Regra de ouro da Agenda: se o cliente já comprou depois do agendamento, a tarefa desaparece da fila.

Telefone na ligação sobrescreve o cadastro: ao salvar uma ligação com telefone preenchido, clientes.telefone é atualizado (somente o telefone; nome e código nunca são alterados pela ligação). Na leitura dos botões WhatsApp, o cadastro tem prioridade; a ligação mais recente com telefone é fallback.

Mensagens de WhatsApp só afirmam o que o sistema sabe: houve contato antes, dias desde o último pedido. Nunca presumem que o cliente pediu, combinou, recebeu ou foi cotado, e nunca citam promoção ou desconto.

🗄️ Banco de Dados e Sincronização
Tabelas principais: filiais, grupos, vendedores, clientes, lancamentos, metas, config, ligacoes, planos_acao, acoes_tratadas, produtos, produtos_cadastro, produtos_mes, comparativo, cidades, vendas_itens, ligacoes_vendas, clientes_importacoes.

Carga e paginação estável: sbFetchAll pagina de 1000 em 1000 e usa ordenação multi-coluna com desempate único (aplicarOrder). Isso evita que páginas concorrentes repitam ou pulem linhas quando há empate na coluna principal (ex.: várias vendas com o mesmo periodo_fim). Tabelas grandes usam chaves de desempate:

vendas_itens_mom: periodo_fim desc, periodo_ini desc, filial_id, cliente_norm, vendedor_id

lancamentos: data desc, id

clientes_importacoes: periodo_fim desc, periodo_ini desc, filial_id, cliente_norm

produtos_mes: mes desc, filial_id, codigo

Tabela produtos_cadastro (global)
Cadastro mestre importado do relatório 331 (chave: codigo_interno).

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
-- RLS desabilitado para permitir o upsert autenticado na importação:
ALTER TABLE produtos_cadastro DISABLE ROW LEVEL SECURITY;
View vendas_itens_mom
Agrega vendas_itens por (filial, período, cliente, vendedor), reduzindo ~10× o volume (ex.: 89k → ~10k linhas) e viabilizando o carregamento no browser (usada por MoM, Geo, Agenda/Cliente 360).

sql
CREATE OR REPLACE VIEW vendas_itens_mom AS
SELECT filial_id, periodo_ini, periodo_fim, cliente_norm, vendedor_id,
       SUM(valor) AS valor, SUM(qtd) AS qtd,
       MIN(produto_codigo) AS produto_codigo,
       MIN(produto_descricao) AS produto_descricao
FROM vendas_itens
GROUP BY filial_id, periodo_ini, periodo_fim, cliente_norm, vendedor_id;
View vendas_itens_produto_cliente_mom
Agrega vendas_itens por (filial, período, produto, cliente, vendedor) — preserva a quebra por produto, necessária para a aba Produtos, Mix, Produto 360 e Top 5 produtos do Cliente 360.

sql
CREATE OR REPLACE VIEW vendas_itens_produto_cliente_mom AS
SELECT filial_id,
       periodo_ini,
       periodo_fim,
       produto_codigo,
       cliente_norm,
       vendedor_id,
       MAX(produto_descricao) AS produto_descricao,
       SUM(valor) AS valor,
       SUM(qtd)   AS qtd
FROM vendas_itens
GROUP BY filial_id, periodo_ini, periodo_fim, produto_codigo, cliente_norm, vendedor_id;
Constraints relevantes
vendedores.id (uuid) com default gen_random_uuid().

clientes_filial_id_codigo_key: unicidade de (filial_id, codigo) em clientes.

Removida a constraint clientes_filial_nome_unique (nomes podem repetir; o código é o identificador).

produtos_cadastro.codigo_interno (PK): o código interno do 331 é a chave única global.

Migração de dados (histórico)
Vendedores antigos foram cadastrados como inativos (10 ex-vendedores + 15 administrativos em Marabá), garantindo que 100% dos lancamentos e vendas_itens tenham vendedor identificado. O ajuste de ERP foi zerado.

⚡ Otimizações de Performance
Paginação estável (supabase.js): ordenação multi-coluna com desempate único evita perda/duplicação de linhas entre páginas paralelas de 1.000 registros. Corrigiu inclusive o falso "ajuste de ERP" no MoM (R$ 10.474,82) que surgia ao importar dias novos.

Motor do MoM (calc_diagnostico.js): varredura única de vendas_itens_mom, agregação unificada (atual + anterior + global num só passe), somaLancamentosUnificado em uma passada, isoToDay sem alocação de Date, buildContext() memoizado (a assinatura do cache inclui o toggle ui.incluirAdministrativos).

Tela do MoM: cache por (vendedor, mês, cidade, escopo, modo e toggle de admins, via adm=1/0); invalidação automática quando os dados são recarregados ou quando o toggle muda.

Aba Produtos: não baixa os ~27 mil produtos do cadastro 331 inteiros no browser. Faz apenas count exato de ativos e busca os metadados (getMetaProdutos) apenas dos códigos vendidos no mês atual/anterior, em lotes paralelos de 200, com cache em memória e paginação (fetchAllPaginado) na view de vendas.

Skeleton + render em duas etapas: cards e resumo primeiro, gráfico no frame seguinte.

Sincronização: Bulk Insert em lotes de 500 (de minutos para segundos).

Impressão: imprimirHTML gera página formatada com CSS próprio.

📱 Mobile
Sidebar com overlay escuro e fechamento automático ao trocar de aba.

Cockpit (modo Período): filtros empilham sem scroll horizontal.

MoM: listas e "Resumo de Impacto" em 1 coluna, valores inteiros.

Inteligência Geográfica: tabela vira cards (data-label); gráficos empilham.

Mapa de Calor: coluna do vendedor fixa à esquerda, células compactas.

Produtos: KPIs empilham (1 ou 2 colunas), barras do Mix encurtam o rótulo e ocultam o valor à direita; tabela com rolagem horizontal contida.

Produto 360: ocupa 100% da largura no mobile, sem scroll horizontal; lista de clientes empilha os botões de ação (💬 📞 👁️) na linha abaixo do nome.

Modais em tela cheia (bottom-sheet); botões do Modo Foco empilhados em 100% da largura.

🧾 Changelog
21/12/2026 — Aba Produtos Comercial, Importação 331 e Estabilidade de Paginação
Área	Mudança
Produtos	Nova aba Produtos 100% comercial (substitui a visão de catálogo/estoque). Baseada no cruzamento do relatório 331 com as vendas do 324.
Produtos	KPIs clicáveis (Faturamento, Vendidos no mês, Top Produto, Curva A 80% da receita, Pararam de vender).
Produtos	Mix por Grupo (Família) e Mix por Fabricante com barras clicáveis que filtram o ranking (destaque visual + rolagem automática + botão limpar).
Produtos	Alertas de Mix (Cairam, Pararam de vender, Cresceram, Concentrados em 1 cliente) clicáveis para abrir o Produto 360.
Produtos	Ranking Comercial com Curva ABC comercial, chips rápidos (Curva A, Top 50, Cresceram, Cairam, Pararam, Novos, Concentrados, 2+ clientes), filtros de grupo/fabricante, ordenação clicável e paginação de 50 em 50.
Produtos	Produto 360: evolução de 6 meses em barras CSS, Top clientes, quem comprava e parou (60+ dias), oportunidade de cross-sell (ativos que nunca compraram o item) e botões de ação 💬 WhatsApp / 📞 Ligar / 👁️ Cliente 360 por cliente.
Produtos	Importação produtos_import.js: lê 331 Cód. Interno (obrigatório) e Cód. Fabricante (opcional), ignora timbre/rodapé/cabeçalhos repetidos, descarta estoque/mínimo/prateleira, faz upsert por codigo_interno e inativa itens ausentes no novo arquivo.
Banco	Criada tabela global produtos_cadastro (com codigo_fabricante, grupo, fabricante, unidade, ativo) e view vendas_itens_produto_cliente_mom.
Supabase	Correção de paginação: sbFetchAll agora aceita múltiplas colunas de ordenação (aplicarOrder). Tabelas grandes (vendas_itens_mom, lancamentos, clientes_importacoes, produtos_mes, clientes, produtos) ganharam colunas de desempate único.
MoM / ERP	Corrigido o falso ajuste de ERP (R
10.474
,
82
)
q
u
e
v
o
l
t
a
v
a
a
o
i
m
p
o
r
t
a
r
d
i
a
s
n
o
v
o
s
:
n
a
~
o
e
r
a
c
a
d
a
s
t
r
o
,
e
r
a
p
e
r
d
a
/
d
u
p
l
i
c
a
c
\c
a
~
o
d
e
l
i
n
h
a
s
n
a
p
a
g
i
n
a
c
\c
a
~
o
p
a
r
a
l
e
l
a
s
e
m
d
e
s
e
m
p
a
t
e
.
O
a
j
u
s
t
e
v
o
l
t
o
u
a
R
10.474,82)quevoltavaaoimportardiasnovos:n 
a
~
 oeracadastro,eraperda/duplica 
c
\c
​
  
a
~
 odelinhasnapagina 
c
\c
​
  
a
~
 oparalelasemdesempate.OajustevoltouaR 0,00.
Arquivos alterados/adicionados em 21/12: js/supabase.js, js/views/produtos.js, js/views/produtos_import.js (novo), SQL de produtos_cadastro e vendas_itens_produto_cliente_mom.

18/12/2026 — Agenda, Ligações, WhatsApp, Cliente 360, Toggle Admins e Telefone
Área	Mudança
Agenda	Corrigido o retorno antigo que continuava na lista depois de registrar a ligação. A fila descobre o cliente (código/nome/CPF) antes de remover repetições. Desempate de ligações no mesmo dia pelo momento de criação.
Ligações	Ao salvar ligação nova, retornos pendentes anteriores do mesmo cliente são encerrados no banco. KPI "Retornos pendentes" passou a contar um por cliente.
Ligações	Telefone preenchido na ligação sobrescreve clientes.telefone (somente telefone; nome e código não são alterados). Botões WhatsApp passam a preferir o telefone do cadastro; ligação mais recente é fallback.
Supabase	Carga de ligacoes ordenada por id (paginação estável).
WhatsApp	Nova mensagem por vendedor + situação do cliente, sem presumir pedidos ou combinados.
Cliente 360	Módulo carregado no main.js; botão 👁️ funcionando na Agenda, Clientes e Cliente 360; selos ABC/RFM calculados ao abrir.
Filtros	Toggle Incluir admins no Cockpit, YoY e MoM (padrão desligado).
MoM	Cache invalidado ao alternar o toggle (buildContext com incluirAdm na assinatura e chave do cache adm=1/0).
Arquivos alterados em 18/12: index.html, js/state.js, js/calc.js, js/calc_diagnostico.js, js/main.js, js/supabase.js, js/whatsapp.js (novo), js/views/painel.js, js/views/analise.js, js/views/agenda.js, js/views/ligacoes.js, js/views/clientes.js, js/views/cliente360.js (novo).

Checklist de validação pós-deploy
Dar um hard refresh (Ctrl+F5) para limpar cache dos módulos JS.

MoM: conferir que "*Inclui R$ 0,00 em ajustes de ERP" aparece no rodapé do Resumo de Impacto e que os totais batem com lancamentos.

Toggle "Incluir admins": alternar no Cockpit, YoY e MoM e confirmar que os números mudam nos três.

Produtos: confirmar que Grupo e Fabricante aparecem preenchidos, que clicar no Mix filtra o Ranking e que o Produto 360 abre sem scroll horizontal.

Ligações/WhatsApp: salvar ligação com telefone novo, conferir atualização em clientes.telefone e no botão Zap.

Agenda: registrar retorno para cliente atrasado e confirmar que ele sai da fila e que a ligação antiga fica com proximo vazio.

⚠️ Pontos de Atenção Conhecidos
Cliente fora do cadastro: ligações cujo cliente não é achado no cadastro aparecem na Agenda, mas sem Cliente 360 (botão cinza) e com mensagem de WhatsApp genérica.

Catálogo 331 grande (~27 mil itens): a maior parte não vende no mês. A aba Produtos mostra isso de forma discreta no hint ("de X ativos no 331") e foca em quem vendeu/parou; não é erro de cadastro.

Top 5 produtos do Cliente 360 ainda lê direto de vendas_itens (enquanto o Produto 360 já usa a view vendas_itens_produto_cliente_mom). O limite de 1.000 linhas por consulta sem paginação ali pode truncar o Top 5 para clientes com muitos itens — vale aplicar o mesmo padrão paginado quando for mexer nessa ficha.

Nomes com apóstrofo (ex.: D'Ávila) no onclick inline da Agenda ainda são um risco; no Produto 360 já usamos delegação por data-*.

Modo Foco: depois de salvar uma ligação, a fila é regerada e o índice volta ao início; itens "pulados" podem reaparecer.

Escopo de filial: se a ligação nova tiver filial diferente da antiga, em escopos filtrados por filial a nova pode ficar fora da visão enquanto a antiga aparece.

Telefones com formatação inconsistente vêm do cadastro (ex.: 9(49) 8132-7975).

RLS de produtos_cadastro: foi desabilitado para permitir o upsert pelo navegador na importação 331. A tabela é catálogo público de produtos (sem dados sensíveis); se um dia quiser reativar RLS, criar policies de SELECT/INSERT/UPDATE para authenticated.

Sem testes automatizados no repositório. As correções de 18/12 e 21/12 foram validadas com scripts SQL de diagnóstico e testes manuais em tela.

🚀 Roadmap Sugerido (novos desenvolvimentos)
Ordenado por retorno esperado. Esforço: P (horas), M (1–3 dias), G (semana+). São sugestões, ainda não implementadas.

Fase 1 — Fechar a base da operação
#	Sugestão	Por quê	Esforço
1	Vínculo definitivo ligação → cliente (cliente_id) em ligacoes	Hoje o vínculo é por código/nome (heurística). Com o id, a regra fica exata e as heurísticas viram rede de segurança.	M
2	Registrar resultado do contato em 1 toque na Agenda	Reduz tempo por ligação e padroniza o dado da fila.	M
3	Registrar automaticamente o envio do Zap como interação do cliente	Hoje o sistema não sabe se o vendedor chamou o cliente pelo WhatsApp.	P/M
4	Templates de mensagem editáveis em Configurações	O gestor ajusta o tom sem depender de deploy.	M
5	Tela "Clientes fora do cadastro"	Resolve os ~50 nomes (CONSUMIDOR etc.) que poluem listas.	M
6	Corrigir o Modo Foco (manter posição na fila ao salvar) e remover onclick inline	Remove comportamentos frágeis conhecidos.	P
Fase 2 — Produtividade e gestão do time
#	Sugestão	Por quê	Esforço
7	Prioridade da fila por score (valor/mês × atraso × RFM)	O vendedor liga primeiro para quem mais vale.	M
8	Painel de produtividade de ligações (ligações/dia, conversão, tempo de atendimento por vendedor)	Base objetiva para cobrar e premiar.	M
9	Metas diárias de contatos com barra na Agenda	Cria ritmo e conecta Agenda ao Cockpit.	P/M
10	Cliente 360 v2 (linha do tempo única, gráfico de compras, previsão de próxima compra; aplicar paginação no Top 5 produtos)	Hoje a ficha é um retrato; o vendedor precisa de história.	M
11	Cross-sell também no Cliente 360 (espelhando o que já existe no Produto 360)	Transforma "ligar para repor" em "ligar para vender mais".	M
12	Churn Rate e LTV na Ficha 1:1	Fecha a visão de saúde da carteira por vendedor.	M
Fase 3 — Plataforma e escala
#	Sugestão	Por quê	Esforço
13	Testes automatizados (Vitest + jsdom) e GitHub Actions	Rede de proteção contra regressão.	M
14	Ambiente de homologação e cache busting nos módulos	Evita testar em produção e cache antigo no navegador.	M
15	Revisão de RLS + trilha de auditoria	Rastreabilidade de quem baixou/editou.	M
16	PWA com cache offline e notificações de retorno	Vendedor externo com sinal ruim.	G
17	Monitoramento de erros (Sentry / log de falhas silenciosas)	Descobrir o problema antes do vendedor reclamar.	P
18	Importação automática MaxData → Supabase (incluindo 331 de produtos)	Elimina planilhas manuais.	G
19	Auto Center (multi-negócio) — aguardando amostra do relatório de OS do MaxData	Expansão do modelo.	G
20	WhatsApp Business API para campanhas em lote	Escala a abordagem; exige avaliar custo e opt-in.	G
Ideia de medição
Manter um indicador permanente: "% de retornos vencidos resolvidos em até 2 dias" e "% do faturamento em produtos Curva A", por vendedor e geral.

Última atualização: 21/12/2026
Status: Operacional. Aba Produtos comercial + importação 331 + correção de paginação estável no Supabase concluídas. Ajuste de ERP em R$ 0,00.