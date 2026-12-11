# Alta Fix — Copiloto Comercial B2B

O Alta Fix é uma plataforma de gestão comercial desenhada sob medida para distribuidoras. O sistema foi construído para responder a três perguntas em segundos: **Como estamos? Onde está o problema? O que fazer agora?**

Esta versão abandona métricas acadêmicas e foca na **ação prática**. Através de diagnósticos inteligentes de perda e ganho de carteira, inteligência geográfica, relatórios executivos em PDF e reuniões 1:1 com zero scroll, o gestor consegue cobrar resultados com precisão cirúrgica.

## 🏗️ Arquitetura e Tecnologias

- **Frontend:** HTML5, CSS3 (Design System próprio e Mobile-First), JavaScript (Vanilla ES6 Modules).
- **Backend/Auth:** Supabase (PostgreSQL + Auth + RLS).
- **Gráficos:** Chart.js.
- **Importação:** SheetJS (XLSX) com leitura assíncrona, mapeamento dinâmico de colunas e cruzamento inteligente de dados.
- **Integração:** WhatsApp API (via `wa.me`) e geração de relatórios para impressão/PDF.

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
    ├── calc_diagnostico.js  # Motor do MoM (Diagnóstico, Cidades, Transferências)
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

Filtros dinâmicos por Mês ou Período customizado.

Radar de "Atenção Agora" com botões de ação rápida (Ligar/Zap) para os vendedores e clientes críticos.

Relatório Matinal gerado em texto para o WhatsApp.

2. Análise & Performance (Diagnóstico Avançado)
YoY: Comparação histórica com leitura de crescimento.

MoM (Mês vs Mês): KPIs de comparação justa (truncando dias para não distorcer a análise) e Drill-down em Clientes Perdidos, Novos, Reativados e em Queda.

Inteligência Geográfica: Faturamento por cidade, evolução do Top 3 e tabela de Risco vs Oportunidade.

Mapa de Calor: Matriz de consistência da equipe (Vendedores x Meses).

Relatório Executivo (PDF): Gera uma página formatada com os principais pontos do mês.

3. Equipe (Ficha 1:1)
Layout de 3 colunas (Zero scroll) otimizado para reuniões frente a frente.

Diagnóstico MoM individual com alertas de dependência.

Movimentação da Carteira: Tabela impressa mostrando Top 5 clientes perdidos, novos e reativados no mês.

Diário de Bordo sincronizado na nuvem e botão "Gerar Resumo" para enviar o combinado via WhatsApp.

4. CRM de Clientes e Agenda
Clientes: Busca universal (Nome, Código, CNPJ ou Cidade), filtros por variação de mês e ordenação inteligente.

Agenda: Fila de trabalho baseada na última ligação do cliente e no ciclo de recompra. Modo Foco responsivo para produtividade na rua. A tarefa desaparece automaticamente se o cliente comprar.

5. Configurações e Importação (Blindado)
Leitura Dinâmica: Identifica as colunas pelo nome do cabeçalho, não pela posição. Suporta cabeçalhos repetidos (MaxData).

Arquitetura de Dados: O Cadastro é a única fonte da verdade (cria clientes e códigos). O 324 apenas atualiza as métricas de vendas sem duplicar registros.

Travas de Segurança: Deduplicação de arquivos por Hash e alerta de sobrescrita de período.

Transferência de Carteira: Botão que move todos os clientes e agendamentos de um vendedor para outro instantaneamente.

🧠 Regras de Negócio Principais
Integridade de Dados: O cruzamento entre Vendas (324) e Cadastro exige que o nome bata. Se o cliente não existe no Cadastro, a venda é ignorada para evitar clientes fantasmas.

Projeção Justa: A projeção de fechamento usa a fórmula (Realizado / Dias Úteis Decorridos) * Dias Úteis Totais. Ela não penaliza quem vende em mais dias.

Truncagem Justa (MoM): Se o mês atual está em andamento, a análise compara do dia 01 até hoje em ambos os meses.

Migração de Clientes: Se o cliente comprou com o Vendedor A no mês passado, mas neste mês com o B, o sistema aponta "Migrou p/ Vendedor B" em vez de "Churn".

Ciclo de Recompra: Usa a mediana de dias entre as compras do cliente para prever o próximo contato e alimentar a Agenda.

Última atualização: 11/12/2026
Status: Operacional — Base de dados blindada, UI polida e Mobile-Ready.