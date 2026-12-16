# Alta Fix — Copiloto Comercial B2B

O Alta Fix é uma plataforma de gestão comercial desenhada sob medida para distribuidoras. O sistema foi construído para responder a três perguntas em segundos: **Como estamos? Onde está o problema? O que fazer agora?**

Esta versão abandona métricas acadêmicas e foca na **ação prática**. Através de diagnósticos inteligentes de perda e ganho de carteira, inteligência geográfica, relatórios executivos em PDF e reuniões 1:1 com zero scroll, o gestor consegue cobrar resultados com precisão cirúrgica.

---

## 🏗️ Arquitetura e Tecnologias

- **Frontend:** HTML5, CSS3 (Design System próprio e Mobile-First), JavaScript (Vanilla ES6 Modules).
- **Backend/Auth:** Supabase (PostgreSQL + Auth + RLS).
- **Gráficos:** Chart.js.
- **Importação:** SheetJS (XLSX) com leitura assíncrona, mapeamento dinâmico de colunas e cruzamento inteligente de dados.
- **Integração:** WhatsApp API (via `wa.me`) e geração de relatórios para impressão/PDF.

---

## 📁 Estrutura de Pastas

```text
├── index.html               # Estrutura principal (Views)
├── css/
│   └── style.css            # Design System, responsividade e animações
└── js/
    ├── main.js              # Bootstrap, Auth, Navegação e Filtros Globais
    ├── state.js             # Estado global
    ├── utils.js             # Helpers (formatadores, WhatsApp, Modais)
    ├── calc.js              # Regras de negócio (metas, projeções, dias úteis)
    ├── calc_diagnostico.js  # Motor do MoM (truncagem, agregações, migração)
    ├── supabase.js          # Comunicação e sincronização (Bulk Insert)
    ├── importer.js          # Parsing das planilhas e travas de segurança
    └── views/
        ├── painel.js        # Cockpit (Macro) e Relatório Matinal
        ├── agenda.js        # Fila de trabalho (Retornos, Recompra, Modo Foco)
        ├── equipe.js        # Ficha 1:1 do vendedor (Movimentação, Diário)
        ├── clientes.js      # CRM tático (Busca Universal, Ordenação, Variação)
        ├── analise.js       # Diagnóstico (YoY, MoM, Geo, Heatmap, PDF)
        └── config.js        # Importação, Metas e Transferência de Carteira
        🖥️ Principais Funcionalidades
1. Cockpit (Macro)
KPIs de ritmo (Faturado, Falta, Projeção, Precisa/Dia) calculados com base nos dias úteis reais do calendário.

Filtros por Mês ou Período customizado (data inicial/final).

Radar de "Atenção Agora" com botões de ação rápida (Ligar / WhatsApp) para vendedores e clientes críticos.

Relatório Matinal em texto pronto para colar no WhatsApp do time.

2. Análise & Performance (Centro de Inteligência)
YoY (Ano contra Ano): comparação histórica com leitura de crescimento; inclui vendedores inativos com histórico; trata base 2025 = 0 com badge "SEM BASE 2025".

MoM (Mês vs Mês) — "Por que caiu?"

Régua única de truncagem (01–diaRef) para totais, pedidos, listas e cidades — o número do topo sempre fecha com a soma das movimentações.

KPIs: Mês Anterior (mesma janela), Mês Atual (realizado em destaque + projeção no hint), Variação (mesma janela), Meta (% realizado).

"Resumo de Impacto" (Perdidos / Queda / Novos-Reativados / Aumento) com drill-down clicável e modal detalhado.

Diferença Novo × Reativado pela primeiraCompra; Estornos/negativos não entram como crescimento; Piso de Ruído por cidade (R
500
)
e
p
o
r
c
l
i
e
n
t
e
(
R
500)eporcliente(R 50).

Detecção de Migração ("Migrou p/ Vendedor X") usando a mesma janela truncada.

Geração de Relatório Executivo em PDF alinhado à régua da tela.

Inteligência Geográfica: Top 10 cidades (ordenado por maior impacto atual/anterior), evolução Top 3, tabela Risco × Oportunidade, filtros de período (Mês/Trimestre/Semestre/Ano com truncagem no ano corrente) e cidade. Cidade "Sem Cidade"/vazia cai em MARABÁ (fallback central).

Mapa de Calor: matriz Vendedor × Mês com consistência do time, respeitando escopo/modo vendedor e incluindo inativos com venda no ano.

Performance: cache de resultados do MoM, skeleton loading e render em duas etapas (cards + impacto em um frame, gráfico no seguinte).

3. Equipe (Ficha 1:1)
Layout de 3 colunas (Zero scroll) otimizado para reuniões frente a frente.

Diagnóstico MoM individual, alertas de dependência e movimentação da carteira (Top 5 perdidos / novos / reativados).

Diário de Bordo sincronizado na nuvem e botão "Gerar Resumo" para mandar o combinado via WhatsApp.

Impressão de Ficha 1:1 com tabela "Movimentação da Carteira" e cabeçalho de identificação.

4. CRM de Clientes e Agenda
Clientes: busca universal (Nome, Código, CNPJ ou Cidade, ignorando acentos), filtros por variação de mês e ordenação clicável.

Agenda: fila de trabalho baseada em retornos agendados, ciclo de recompra (mediana de dias entre compras) e reativação.

Regra de ouro: se o cliente já comprou depois do agendamento, a tarefa desaparece da fila.

Modo Foco responsivo para produtividade na rua; botões grandes no mobile.

Impressão de lista filtrada para os vendedores levarem à rua.

5. Configurações e Importação (Blindado)
Leitura dinâmica: o importador encontra o cabeçalho pelo nome ("Código", "Nome", "CNPJ", "Cidade", "Fone") e ignora cabeçalhos repetidos no meio do arquivo (MaxData).

Arquitetura de dados: o Cadastro é a única fonte da verdade (cria clientes e códigos oficiais). O 324 apenas atualiza métricas de venda (faturamento, última compra, vendedor), sem criar duplicados nem sobrescrever código.

Travas de segurança: deduplicação de arquivos por hash (sessão) e alerta de sobrescrita quando o período já possui lançamentos.

Sincronização em lote (Bulk Insert) de 500 em 500 para manter o tempo total na casa dos segundos.

Transferência de Carteira: move clientes e agendamentos pendentes entre vendedores instantaneamente.

🧠 Regras de Negócio Principais
Integridade de dados (Cadastro × Vendas): o cruzamento exige que o nome do cliente no 324 bata com o Cadastro (por codigo ou nome normalizado). Se não existir no Cadastro, a venda é ignorada para evitar clientes fantasmas.

Vendedor administrativo: vendas e registros de clientes ligados a vendedores com papel = 'administrativo' são excluídos do consolidado "Todo o time" (Cockpit e MoM). Isso reflete a regra de que administrativo não é faturamento.

Vendedor inativo: aparece no histórico (MoM, YoY, Heatmap) em qualquer mês em que teve lançamento, mas não entra na operação atual (metas, agenda, seletor "Modo Vendedor").

Projeção Justa: (Realizado / Dias Úteis Decorridos) × Dias Úteis Totais. Não penaliza quem vende em mais dias nem "premia" quem concentra vendas.

Truncagem Justa (MoM): no mês corrente, totais, pedidos, listas e cidades usam a mesma janela 01–diaRef. No mês fechado, cada mês usa o próprio tamanho.

Chave de cliente: cod:<codigo> quando disponível; fallback norm:<nomeNormalizado>. Impede que o mesmo cliente em meses diferentes apareça como "perdido" e "novo" ao mesmo tempo.

Estornos/Ajustes negativos: nunca viram "crescimento". São tratados como estorno/perda no período.

Fallback de Cidade: qualquer cliente sem cidade ('', '_', 'SEM CIDADE') é agregado em MARABÁ (regra de negócio para vendas sem cadastro — "consumidor").

Migração entre Vendedores: se o cliente comprou com Vendedor A no mês anterior e com Vendedor B neste mês, o sistema marca "Migrou p/ Vendedor B" em vez de Churn.

Ciclo de Recompra: calculado pela mediana dos intervalos entre compras. Alimenta a Agenda.

Ajuste de ERP: diferença entre o total consolidado de lancamentos e a soma dos clientes no período. Deve ser R$ 0,00 — o aviso só aparece quando sobra resíduo (sinal de dado fora de paridade).

🗄️ Banco de Dados e Sincronização
View vendas_itens_mom
View agregada criada para o MoM — soma vendas_itens por (filial, período, cliente, vendedor), reduzindo ~10× o volume (ex.: 89k → ~10k linhas) e viabilizando o carregamento no browser.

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

clientes_filial_id_codigo_key — unicidade de (filial_id, codigo) em clientes (garante código oficial do Cadastro).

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
∗
∗
R
275mil(in 
ı
ˊ
 ciododiagn 
o
ˊ
 stico)para∗∗R 0,00**.

⚡ Otimizações de Performance
Motor do MoM (calc_diagnostico.js): varredura única de vendas_itens_mom por cálculo, agregação unificada (atual + anterior + global num só passe), somaLancamentosUnificado em uma passada, isoToDay sem alocação de Date, buildContext() memoizado por referência de array.

Tela do MoM: cache de resultado por (vendedor, mês, cidade, escopo, modo) — alternar entre meses já visitados é instantâneo; invalidação automática quando os dados do banco são recarregados.

Skeleton + render em duas etapas: os cards e o resumo aparecem primeiro; o gráfico entra em seguida, sem travar a leitura.

Sincronização: Bulk Insert em lotes de 500 (de minutos → segundos).

Impressão: imprimirHTML gera página formatada com CSS próprio e botão de fechar a aba (não fecha automaticamente ao cancelar).

📱 Mobile
Sidebar com overlay escuro e fechamento automático ao trocar de aba.

Cockpit (modo Período): filtros empilham e não geram scroll horizontal.

MoM: listas e "Resumo de Impacto" em 1 coluna; valores inteiros (sem ...).

Inteligência Geográfica: tabela vira cards com data-label; gráficos empilham; período-bar empilha.

Mapa de Calor: coluna do vendedor fixa à esquerda; células compactas; scroll horizontal na tabela.

Modais: abrem em tela cheia (bottom-sheet); botões do Modo Foco empilhados em 100% de largura.

Última atualização: 16/12/2026
Status: Operacional — Base íntegra, MoM confiável (ajuste de ERP em R$ 0,00), Mobile-first, Performance otimizada.

Próximos passos mapeados (não implementados)
Clientes fora do Cadastro (~50 nomes como CONSUMIDOR, ADRIEL SALES BEZERRA): não geram ajuste, mas poluem as listas do MoM. Decisão de negócio: cadastrar, criar cliente virtual ou filtrar.

Mobile das abas restantes: Equipe (Ficha 1:1), Clientes, Produtos, Ligações — ainda não validadas em tela pequena.

Auto Center (multi-negócio): tipo de filial + OS + natureza de receita (peça/serviço/pneu). Aguardando amostra do relatório de OS do MaxData.

Novos KPIs: Churn Rate, LTV na Ficha 1:1, oportunidades de cross-sell via vendas_itens.