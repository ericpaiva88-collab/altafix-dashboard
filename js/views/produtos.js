// ============================================================
// views/produtos.js — Produtos (Análise Comercial)
// Fonte: produtos_cadastro (331) + vendas_itens_produto_cliente_mom (324)
// ============================================================

import { state, ui, session } from '../state.js';
import { fmtBRL, fmtNum, escapeHtml, normalizarNomeCliente, isoDate, diffDias, toast } from '../utils.js';
import { filialNoEscopo } from '../calc.js';
import { listarMesesComDados } from '../calc_diagnostico.js';
import { abrirModalImportacao331 } from './produtos_import.js';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
               'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

let _ultimoContainerId = null;
let _dadosAtuais = null;
let _cadastroAtual = null;
let _mesRefAtual = null;

// ------------------------------------------------------------
// Helper de paginação (Supabase corta em 1000 linhas por padrão)
// ------------------------------------------------------------
async function fetchAllPaginado(buildQuery) {
  const PAGE = 1000;
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
function garantirEstilosProdutos() {
  if (document.getElementById('produtos-styles')) return;
  const style = document.createElement('style');
  style.id = 'produtos-styles';
  style.textContent = `
    .pmix-bar { display:flex; align-items:center; gap:8px; padding:6px 0; font-size:12px; }
    .pmix-label { width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#334155; }
    .pmix-track { flex:1; height:8px; background:#f1f5f9; border-radius:4px; overflow:hidden; }
    .pmix-fill { height:100%; background:#0B0B0B; }
    .pmix-pct { width:60px; text-align:right; font-weight:600; }
    .p360-grid { display:grid; grid-template-columns: 1fr 1fr; gap:20px; }
    .p360-card { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:16px; }
    .p360-title { font-size:13px; font-weight:700; margin-bottom:10px; }
    .p360-item { padding:6px 0; border-bottom:1px solid #e2e8f0; font-size:12px; display:flex; justify-content:space-between; gap:8px; }
    .p360-item:last-child { border-bottom:none; }
    .p360-item .nome { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .p360-item .val { font-weight:600; white-space:nowrap; }
    .p360-vazio { padding:8px; color:#888; font-size:12px; text-align:center; }
    @media (max-width: 900px) {
      .p360-grid { grid-template-columns: 1fr; }
      .pmix-label { width:120px; }
    }
  `;
  document.head.appendChild(style);
}

function getContainer() {
  const el = document.getElementById('tab-produtos')
    || document.querySelector('[data-tab="produtos"]')
    || document.getElementById('produtos')
    || (() => {
         const k = document.getElementById('produtos-kpis');
         return k ? (k.closest('.tab-content') || k.parentElement) : null;
       })();
  if (el) { _ultimoContainerId = el.id; return el; }

  const novo = document.createElement('div');
  novo.id = 'tab-produtos';
  novo.className = 'tab-content';
  document.body.appendChild(novo);
  _ultimoContainerId = novo.id;
  return novo;
}

function mesLabel(mesRef) {
  if (!mesRef) return '—';
  const [a, m] = mesRef.split('-');
  return MESES[parseInt(m, 10) - 1] + ' / ' + a;
}

function mesAnterior(mesRef) {
  const [a, m] = mesRef.split('-').map(Number);
  const d = new Date(a, m - 2, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

// ------------------------------------------------------------
// Carregamento (com paginação e cache em state)
// ------------------------------------------------------------
async function getCadastro(forceReload = false) {
  if (!forceReload && state._produtosCacheCadastro) return state._produtosCacheCadastro;

  const data = await fetchAllPaginado(() =>
    session.sb
      .from('produtos_cadastro')
      .select('codigo_interno, codigo_fabricante, descricao, unidade, fabricante, grupo, ativo')
      .order('codigo_interno', { ascending: true })
  );

  state._produtosCacheCadastro = data || [];
  return state._produtosCacheCadastro;
}

async function getVendasMes(mesRef, forceReload = false) {
  if (!forceReload && state._produtosCacheVendas && state._produtosCacheVendas[mesRef]) {
    return state._produtosCacheVendas[mesRef];
  }
  if (!state._produtosCacheVendas) state._produtosCacheVendas = {};

  const start = mesRef + '-01';
  const [a, m] = mesRef.split('-').map(Number);
  const ultimoDia = new Date(a, m, 0).getDate();
  const end = mesRef + '-' + String(ultimoDia).padStart(2, '0');

  const data = await fetchAllPaginado(() =>
    session.sb
      .from('vendas_itens_produto_cliente_mom')
      .select('filial_id, periodo_ini, periodo_fim, produto_codigo, cliente_norm, vendedor_id, valor, qtd, produto_descricao')
      .gte('periodo_fim', start)
      .lte('periodo_ini', end)
      .order('periodo_ini', { ascending: true })
      .order('periodo_fim', { ascending: true })
      .order('produto_codigo', { ascending: true })
      .order('cliente_norm', { ascending: true })
      .order('vendedor_id', { ascending: true })
  );

  state._produtosCacheVendas[mesRef] = data || [];
  return state._produtosCacheVendas[mesRef];
}

// ------------------------------------------------------------
// Render principal
// ------------------------------------------------------------
export async function renderProdutos() {
  garantirEstilosProdutos();
  const container = getContainer();
  container.innerHTML = renderSkeleton();

  try {
    const cadastro = await getCadastro();
    const meses = listarMesesComDados(ui.modoVendedor || null);
    const mesRef = state._produtosMesRef && meses.includes(state._produtosMesRef)
      ? state._produtosMesRef
      : (meses[0] || new Date().toISOString().slice(0, 7));

    state._produtosMesRef = mesRef;
    _mesRefAtual = mesRef;

    const mesAnt = mesAnterior(mesRef);
    const [vendasAt, vendasAnt] = await Promise.all([
      getVendasMes(mesRef),
      getVendasMes(mesAnt)
    ]);

    const dados = computeDados(cadastro, vendasAt, vendasAnt, mesRef, mesAnt);
    _dadosAtuais = dados;
    _cadastroAtual = cadastro;

    container.innerHTML = buildHTML(dados, cadastro, meses, mesRef);
    bindEventos(container, dados, cadastro, mesRef, meses);
  } catch (err) {
    console.error('[Produtos]', err);
    container.innerHTML = renderErro(err);
  }
}

window._renderProdutos = renderProdutos;

// ------------------------------------------------------------
// Cálculo
// ------------------------------------------------------------
function computeDados(cadastro, vendasAt, vendasAnt, mesRef, mesAnt) {
  const cadastroMap = {};
  cadastro.forEach(c => { cadastroMap[c.codigo_interno] = c; });

  const adminIds = ui.incluirAdministrativos
    ? new Set()
    : new Set((state.vendedores || []).filter(v => v.papel === 'administrativo').map(v => v.id));

  const filtrarVend = v => {
    const vendId = v.vendedor_id || v.vendedorId;
    if (ui.modoVendedor && vendId !== ui.modoVendedor) return false;
    if (!ui.incluirAdministrativos && vendId && adminIds.has(vendId)) return false;
    return true;
  };
  const filtrarFilial = v => filialNoEscopo(v.filial_id || v.filialId, ui.escopoAtual);

  const atF = vendasAt.filter(v => filtrarFilial(v) && filtrarVend(v));
  const antF = vendasAnt.filter(v => filtrarFilial(v) && filtrarVend(v));

  const agAt = {};
  const agAnt = {};
  const clientesPorProd = {};
  const valorPorCliPorProd = {};

  atF.forEach(v => {
    const cod = v.produto_codigo || v.produtoCodigo;
    if (!cod) return;
    if (!agAt[cod]) agAt[cod] = { valor: 0, qtd: 0, descricao: v.produto_descricao || v.produtoDescricao || '' };
    agAt[cod].valor += Number(v.valor) || 0;
    agAt[cod].qtd += Number(v.qtd) || 0;

    const cli = v.cliente_norm || v.clienteNorm;
    if (cli) {
      if (!clientesPorProd[cod]) clientesPorProd[cod] = new Set();
      clientesPorProd[cod].add(cli);
      if (!valorPorCliPorProd[cod]) valorPorCliPorProd[cod] = {};
      valorPorCliPorProd[cod][cli] = (valorPorCliPorProd[cod][cli] || 0) + (Number(v.valor) || 0);
    }
  });

  antF.forEach(v => {
    const cod = v.produto_codigo || v.produtoCodigo;
    if (!cod) return;
    if (!agAnt[cod]) agAnt[cod] = { valor: 0, qtd: 0 };
    agAnt[cod].valor += Number(v.valor) || 0;
    agAnt[cod].qtd += Number(v.qtd) || 0;
  });

  const todos = new Set([...Object.keys(agAt), ...Object.keys(agAnt)]);
  const ranking = [...todos].map(cod => {
    const a = agAt[cod] || { valor: 0, qtd: 0, descricao: '' };
    const b = agAnt[cod] || { valor: 0, qtd: 0 };
    const cad = cadastroMap[cod] || {};
    const delta = a.valor - b.valor;
    const deltaPct = b.valor > 0 ? (delta / b.valor) * 100 : null;

    let status = 'estavel';
    if (a.valor === 0 && b.valor > 0) status = 'parou';
    else if (b.valor === 0 && a.valor > 0) status = 'novo';
    else if (deltaPct != null && deltaPct >= 10) status = 'cresceu';
    else if (deltaPct != null && deltaPct <= -10) status = 'caiu';

    return {
      codigo: cod,
      descricao: cad.descricao || a.descricao || '(sem descrição)',
      grupo: cad.grupo || 'Sem grupo',
      fabricante: cad.fabricante || 'Sem fabricante',
      unidade: cad.unidade || '',
      valor: a.valor,
      qtd: a.qtd,
      valorAnt: b.valor,
      delta,
      deltaPct,
      numClientes: clientesPorProd[cod] ? clientesPorProd[cod].size : 0,
      status
    };
  });

  const totalFat = ranking.reduce((s, p) => s + p.valor, 0);
  ranking.forEach(p => { p.pct = totalFat > 0 ? (p.valor / totalFat) * 100 : 0; });
  ranking.sort((a, b) => b.valor - a.valor);
  let acum = 0;
  ranking.forEach(p => {
    acum += p.pct;
    p.curva = acum <= 80 ? 'A' : (acum <= 95 ? 'B' : 'C');
  });

  const mixGrupo = agruparMix(ranking, 'grupo');
  const mixFabricante = agruparMix(ranking, 'fabricante');

  const cairam = ranking.filter(p => p.status === 'caiu').slice(0, 10);
  const pararam = ranking.filter(p => p.status === 'parou').slice(0, 10);
  const cresceram = ranking.filter(p => p.status === 'cresceu').slice(0, 10);

  const concentrados = ranking.filter(p => {
    if (p.valor < 500) return false;
    const mapCli = valorPorCliPorProd[p.codigo];
    if (!mapCli) return false;
    const vals = Object.values(mapCli);
    if (vals.length < 2) return true;
    const maxVal = Math.max(...vals);
    return (maxVal / p.valor) > 0.8;
  }).slice(0, 10);

  const produtosAtivos = ranking.filter(p => p.valor > 0).length;
  const produtosCadastradosAtivos = cadastro.filter(c => c.ativo !== false).length;
  const produtosSemVenda = Math.max(0, produtosCadastradosAtivos - produtosAtivos);
  const topProduto = ranking[0] || null;
  const curvaA = ranking.filter(p => p.curva === 'A');

  return {
    mesRef, mesAnt,
    kpis: {
      totalProdutos: produtosCadastradosAtivos,
      faturamento: totalFat,
      qtdVendida: ranking.reduce((s, p) => s + p.qtd, 0),
      produtosAtivos,
      produtosSemVenda,
      topProduto,
      pctTopProduto: topProduto ? topProduto.pct : 0,
      curvaA
    },
    ranking,
    mixGrupo,
    mixFabricante,
    alertas: { cairam, pararam, cresceram, concentrados },
    cadastroVazio: cadastro.length === 0
  };
}

function agruparMix(ranking, campo) {
  const mapa = {};
  ranking.forEach(p => {
    if (p.valor <= 0) return;
    const k = p[campo] || 'Sem ' + campo;
    if (!mapa[k]) mapa[k] = { nome: k, valor: 0, qtd: 0 };
    mapa[k].valor += p.valor;
    mapa[k].qtd += p.qtd;
  });
  const arr = Object.values(mapa);
  const total = arr.reduce((s, x) => s + x.valor, 0);
  arr.forEach(x => { x.pct = total > 0 ? (x.valor / total) * 100 : 0; });
  arr.sort((a, b) => b.valor - a.valor);
  return arr.slice(0, 12);
}

// ------------------------------------------------------------
// HTML
// ------------------------------------------------------------
function renderSkeleton() {
  return `
    <h1 style="font-size:22px; margin:0 0 4px;">Produtos</h1>
    <p style="color:#64748b; font-size:13px; margin:0 0 16px;">Análise comercial — base do relatório 331 + vendas 324.</p>
    <div class="grid-kpis" style="margin-bottom:20px; display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
      ${'<div class="kpi-card"><div class="skeleton skeleton-text" style="width:60%;height:11px;margin-bottom:16px;"></div><div class="skeleton" style="height:38px;width:80%;border-radius:4px;"></div></div>'.repeat(4)}
    </div>
    <div class="card-painel"><div class="skeleton skeleton-box" style="height:260px;border-radius:6px;"></div></div>
  `;
}

function renderErro(err) {
  const msg = err?.message || 'Erro desconhecido';
  const dica = msg.toLowerCase().includes('relation') || msg.toLowerCase().includes('does not exist')
    ? '<p style="font-size:13px; color:#64748b; margin-top:8px;">Se a tabela ou view não existe, rode o SQL do Bloco 1 no Supabase (SQL Editor).</p>'
    : '';
  return `
    <h1 style="font-size:22px; margin:0 0 4px;">Produtos</h1>
    <div class="card-painel" style="padding:24px; margin-top:16px; text-align:center;">
      <div style="font-size:15px; font-weight:600; color:var(--af-vermelho); margin-bottom:8px;">Erro ao carregar Produtos</div>
      <div style="font-size:12px; color:#64748b;">${escapeHtml(msg)}</div>
      ${dica}
    </div>
  `;
}

function renderMix(arr) {
  if (!arr.length) return '<div class="p360-vazio">Sem dados.</div>';
  const max = arr[0].valor || 1;
  return arr.map(x => {
    const w = (x.valor / max) * 100;
    return `
      <div class="pmix-bar">
        <div class="pmix-label" title="${escapeHtml(x.nome)}">${escapeHtml(x.nome)}</div>
        <div class="pmix-track"><div class="pmix-fill" style="width:${w}%"></div></div>
        <div class="pmix-pct">${x.pct.toFixed(1)}%</div>
        <div style="width:90px; text-align:right; color:#64748b;">${fmtBRL(x.valor)}</div>
      </div>
    `;
  }).join('');
}

function buildHTML(d) {
  const gruposSet = new Set();
  const fabSet = new Set();
  d.ranking.forEach(p => {
    if (p.grupo) gruposSet.add(p.grupo);
    if (p.fabricante) fabSet.add(p.fabricante);
  });
  const gruposOpts = [...gruposSet].sort().map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
  const fabOpts = [...fabSet].sort().map(f => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');

  const meses = listarMesesComDados(ui.modoVendedor || null);
  const mesOpts = meses.map(m => `<option value="${m}" ${m === d.mesRef ? 'selected' : ''}>${mesLabel(m)}</option>`).join('');

  const bannerCadastro = d.cadastroVazio
    ? `<div style="background:#FEF3C7; border-left:4px solid #F59E0B; padding:12px 16px; border-radius:6px; margin-bottom:16px; font-size:13px;">
         ⚠ <strong>Base de produtos vazia.</strong> Clique em <strong>Importar 331</strong> para carregar o cadastro.
       </div>` : '';

  const k = d.kpis;
  return `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px; gap:12px; flex-wrap:wrap;">
      <div>
        <h1 style="font-size:22px; margin:0;">Produtos</h1>
        <p style="color:#64748b; font-size:13px; margin:4px 0 0;">Análise comercial — base do relatório 331 + vendas 324.</p>
      </div>
      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
        <button class="btn btn-primary" id="prod-btn-import">📥 Importar 331</button>
        <select id="prod-mes" style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">${mesOpts}</select>
        <button class="btn btn-sm" id="prod-refresh" title="Atualizar dados">🔄</button>
      </div>
    </div>

    ${bannerCadastro}

    <div class="grid-kpis" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-bottom:20px;">
      <div class="kpi-card">
        <div class="kpi-header">FATURAMENTO NO PERÍODO</div>
        <div class="kpi-value">${fmtBRL(k.faturamento)}</div>
        <div class="kpi-hint">${fmtNum(k.qtdVendida, 0)} unidades · ${mesLabel(d.mesRef)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-header">PRODUTOS ATIVOS</div>
        <div class="kpi-value">${k.produtosAtivos}</div>
        <div class="kpi-hint">${k.produtosSemVenda} cadastrados sem venda no mês</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-header">TOP PRODUTO</div>
        <div class="kpi-value" style="font-size:15px;">${escapeHtml(k.topProduto ? k.topProduto.descricao.slice(0, 40) : '—')}</div>
        <div class="kpi-hint">${k.topProduto ? fmtBRL(k.topProduto.valor) + ' · ' + k.pctTopProduto.toFixed(1) + '% do total' : '—'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-header">CURVA A (COMERCIAL)</div>
        <div class="kpi-value" style="color:var(--af-verde);">${k.curvaA.length}</div>
        <div class="kpi-hint">Produtos que somam 80% do faturamento</div>
      </div>
    </div>

    <div class="card-painel" style="margin-bottom:20px;">
      <div class="card-title-row" style="padding:16px 20px; border-bottom:1px solid #eee; display:flex; justify-content:space-between; align-items:center;">
        <h3 style="margin:0;">Ranking Comercial de Produtos</h3>
        <span id="prod-count" style="font-size:12px; color:#64748b;">${d.ranking.length} itens</span>
      </div>
      <div style="padding:12px 20px; display:flex; gap:8px; flex-wrap:wrap;">
        <input id="prod-busca" placeholder="Buscar código ou descrição..." style="flex:1; min-width:200px; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
        <select id="prod-grupo" style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
          <option value="">Todos os grupos</option>${gruposOpts}
        </select>
        <select id="prod-fabricante" style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
          <option value="">Todos os fabricantes</option>${fabOpts}
        </select>
        <select id="prod-status" style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
          <option value="">Todos os status</option>
          <option value="cresceu">Cresceram</option>
          <option value="caiu">Cairam</option>
          <option value="parou">Pararam</option>
          <option value="novo">Novos</option>
          <option value="estavel">Estáveis</option>
        </select>
      </div>
      <div style="overflow-x:auto;">
        <table class="tabela-cockpit" style="width:100%;">
          <thead>
            <tr>
              <th>CURVA</th>
              <th>CÓDIGO</th>
              <th>DESCRIÇÃO</th>
              <th>GRUPO</th>
              <th>FABRICANTE</th>
              <th class="num">QTD</th>
              <th class="num">FATURAMENTO</th>
              <th class="num">CLIENTES</th>
              <th class="num">VARIAÇÃO</th>
              <th>STATUS</th>
            </tr>
          </thead>
          <tbody id="prod-tbody"></tbody>
        </table>
      </div>
    </div>

    <div style="display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-bottom:20px;">
      <div class="card-painel">
        <div class="card-title-row" style="padding:16px 20px; border-bottom:1px solid #eee;">
          <h3 style="margin:0;">Mix por Grupo (Família)</h3>
        </div>
        <div style="padding:12px 20px;">${renderMix(d.mixGrupo)}</div>
      </div>
      <div class="card-painel">
        <div class="card-title-row" style="padding:16px 20px; border-bottom:1px solid #eee;">
          <h3 style="margin:0;">Mix por Fabricante</h3>
        </div>
        <div style="padding:12px 20px;">${renderMix(d.mixFabricante)}</div>
      </div>
    </div>

    <div class="card-painel">
      <div class="card-title-row" style="padding:16px 20px; border-bottom:1px solid #eee;">
        <h3 style="margin:0;">Alertas de Mix</h3>
      </div>
      <div style="padding:16px 20px; display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
        ${renderAlerta('🔻 Cairam no mês', d.alertas.cairam, 'neg')}
        ${renderAlerta('⛔ Pararam de vender', d.alertas.pararam, 'neg')}
        ${renderAlerta('🚀 Cresceram', d.alertas.cresceram, 'pos')}
        ${renderAlerta('⚠ Concentrados em 1 cliente', d.alertas.concentrados, 'warn')}
      </div>
    </div>
  `;
}

function renderAlerta(titulo, lista, tipo) {
  const cor = tipo === 'neg' ? 'var(--af-vermelho)' : tipo === 'pos' ? 'var(--af-verde)' : 'var(--af-amarelo)';
  if (!lista || lista.length === 0) {
    return `<div><div style="font-size:13px; font-weight:700; color:${cor}; margin-bottom:8px;">${titulo}</div><div style="font-size:12px; color:#888; padding:8px;">Nada por aqui.</div></div>`;
  }
  return `
    <div>
      <div style="font-size:13px; font-weight:700; color:${cor}; margin-bottom:8px;">${titulo} <span style="font-weight:400; font-size:11px; color:#94a3b8;">(${lista.length})</span></div>
      ${lista.map(p => `
        <div class="p360-item" style="cursor:pointer;" data-prod-alerta="${escapeHtml(p.codigo)}">
          <div class="nome" title="${escapeHtml(p.descricao)}">${escapeHtml(p.descricao.slice(0, 45))}</div>
          <div class="val" style="color:${cor};">${fmtBRL(Math.abs(p.delta))}</div>
        </div>
      `).join('')}
    </div>
  `;
}

// ------------------------------------------------------------
// Interações
// ------------------------------------------------------------
function bindEventos(container, dados, cadastro, mesRef, meses) {
  document.getElementById('prod-btn-import').onclick = () => abrirModalImportacao331();

  document.getElementById('prod-mes').onchange = e => {
    state._produtosMesRef = e.target.value;
    renderProdutos();
  };

  document.getElementById('prod-refresh').onclick = async () => {
    state._produtosCacheCadastro = null;
    state._produtosCacheVendas = {};
    await renderProdutos();
    toast('🔄 Produtos atualizados.');
  };

  const tbody = document.getElementById('prod-tbody');
  const countEl = document.getElementById('prod-count');
  const inputs = ['prod-busca', 'prod-grupo', 'prod-fabricante', 'prod-status'];

  const aplicarFiltros = () => {
    const busca = (document.getElementById('prod-busca').value || '').trim().toLowerCase();
    const grupo = document.getElementById('prod-grupo').value;
    const fab = document.getElementById('prod-fabricante').value;
    const status = document.getElementById('prod-status').value;

    const filtrada = dados.ranking.filter(p => {
      if (grupo && p.grupo !== grupo) return false;
      if (fab && p.fabricante !== fab) return false;
      if (status && p.status !== status) return false;
      if (busca) {
        const t = (p.codigo + ' ' + p.descricao).toLowerCase();
        if (!t.includes(busca)) return false;
      }
      return true;
    });
    countEl.textContent = filtrada.length + ' itens';
    tbody.innerHTML = renderRankingRows(filtrada);
  };

  inputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.oninput = aplicarFiltros; el.onchange = aplicarFiltros; }
  });

  aplicarFiltros();

  tbody.addEventListener('click', e => {
    const tr = e.target.closest('tr[data-codigo]');
    if (!tr) return;
    const codigo = tr.dataset.codigo;
    const prod = dados.ranking.find(p => p.codigo === codigo);
    if (prod) abrirProduto360(prod, mesRef);
  });

  container.querySelectorAll('[data-prod-alerta]').forEach(el => {
    el.onclick = () => {
      const prod = dados.ranking.find(p => p.codigo === el.dataset.prodAlerta);
      if (prod) abrirProduto360(prod, mesRef);
    };
  });
}

function renderRankingRows(lista) {
  if (lista.length === 0) {
    return '<tr><td colspan="10" style="text-align:center; padding:24px; color:#888;">Nenhum produto com esses filtros.</td></tr>';
  }
  const visivel = lista.slice(0, 500);
  return visivel.map(p => {
    const corCurva = p.curva === 'A' ? 'var(--af-verde)' : p.curva === 'B' ? 'var(--af-amarelo)' : '#64748b';
    let statusBadge = '';
    if (p.status === 'cresceu') statusBadge = '<span class="badge ok">▲ Cresceu</span>';
    else if (p.status === 'caiu') statusBadge = '<span class="badge danger">▼ Caiu</span>';
    else if (p.status === 'parou') statusBadge = '<span class="badge danger">Parou</span>';
    else if (p.status === 'novo') statusBadge = '<span class="badge" style="background:#E0E7FF; color:#3730A3;">✨ Novo</span>';
    else statusBadge = '<span class="badge neutral">—</span>';

    let varTxt = '<span style="color:#94a3b8;">—</span>';
    if (p.deltaPct != null) {
      const cor = p.delta >= 0 ? 'var(--af-verde)' : 'var(--af-vermelho)';
      varTxt = `<span style="color:${cor}; font-weight:600;">${p.delta >= 0 ? '▲' : '▼'} ${Math.abs(p.deltaPct).toFixed(1)}%</span>`;
    } else if (p.valor > 0 && p.valorAnt === 0) {
      varTxt = '<span style="color:#3730A3; font-weight:600;">Novo</span>';
    }

    return `
      <tr data-codigo="${escapeHtml(p.codigo)}" style="cursor:pointer;">
        <td><span class="badge" style="background:${corCurva}15; color:${corCurva}; border:1px solid ${corCurva}30; font-weight:700;">${p.curva}</span></td>
        <td><strong>${escapeHtml(p.codigo)}</strong></td>
        <td style="max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(p.descricao)}">${escapeHtml(p.descricao)}</td>
        <td style="font-size:12px; color:#64748b;">${escapeHtml(p.grupo)}</td>
        <td style="font-size:12px; color:#64748b;">${escapeHtml(p.fabricante)}</td>
        <td class="num">${fmtNum(p.qtd, 0)}</td>
        <td class="num"><strong>${fmtBRL(p.valor)}</strong></td>
        <td class="num">${p.numClientes}</td>
        <td class="num">${varTxt}</td>
        <td>${statusBadge}</td>
      </tr>
    `;
  }).join('');
}

// ------------------------------------------------------------
// Produto 360 (modal)
// ------------------------------------------------------------
async function abrirProduto360(produto, mesRef) {
  garantirEstilosProdutos();

  let modal = document.getElementById('modal-produto-360');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-produto-360';
    modal.className = 'modal';
    modal.innerHTML = '<div class="modal-content" style="max-width:960px; padding:0; height:85vh; display:flex; flex-direction:column; overflow:hidden;"></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target.id === 'modal-produto-360') modal.classList.remove('show'); });
  }
  const mc = modal.querySelector('.modal-content');

  mc.innerHTML = `
    <div style="padding:16px 24px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
      <div style="min-width:0;">
        <h2 style="font-size:18px; margin:0;">${escapeHtml(produto.descricao)}</h2>
        <p style="font-size:12px; margin:4px 0 0; color:#64748b;">
          Cód. interno: <strong>${escapeHtml(produto.codigo)}</strong> · Grupo: ${escapeHtml(produto.grupo)} · Fabricante: ${escapeHtml(produto.fabricante)}
        </p>
      </div>
      <button class="btn btn-sm" id="p360-fechar">Fechar</button>
    </div>
    <div style="padding:20px 24px; overflow-y:auto; flex:1;">
      <div id="p360-body">
        <div class="p360-vazio">Carregando dados do produto…</div>
      </div>
    </div>
  `;
  modal.classList.add('show');
  document.getElementById('p360-fechar').onclick = () => modal.classList.remove('show');

  try {
    const dados = await carregarDadosProduto360(produto, mesRef);
    const body = document.getElementById('p360-body');
    if (!body) return;
    body.innerHTML = renderProduto360Body(dados, produto, mesRef);
  } catch (err) {
    console.error('[Produto 360]', err);
    const body = document.getElementById('p360-body');
    if (body) body.innerHTML = `<div class="p360-vazio" style="color:#dc2626;">Erro ao carregar dados: ${escapeHtml(err.message || '')}</div>`;
  }
}

async function carregarDadosProduto360(produto, mesRef) {
  const [ano, mes] = mesRef.split('-').map(Number);
  const dIni = new Date(ano, mes - 12, 1);
  const mesIni = dIni.getFullYear() + '-' + String(dIni.getMonth() + 1).padStart(2, '0') + '-01';

  const data = await fetchAllPaginado(() =>
    session.sb
      .from('vendas_itens_produto_cliente_mom')
      .select('periodo_ini, periodo_fim, cliente_norm, vendedor_id, filial_id, valor, qtd')
      .eq('produto_codigo', produto.codigo)
      .gte('periodo_fim', mesIni)
      .order('periodo_fim', { ascending: true })
      .order('cliente_norm', { ascending: true })
  );

  const adminIds = ui.incluirAdministrativos
    ? new Set()
    : new Set((state.vendedores || []).filter(v => v.papel === 'administrativo').map(v => v.id));

  const rows = (data || []).filter(v => {
    if (!filialNoEscopo(v.filial_id, ui.escopoAtual)) return false;
    if (ui.modoVendedor && v.vendedor_id !== ui.modoVendedor) return false;
    if (!ui.incluirAdministrativos && v.vendedor_id && adminIds.has(v.vendedor_id)) return false;
    return true;
  });

  const porMes = {};
  const porCliente = {};
  const compradoresSet = new Set();

  rows.forEach(v => {
    const mk = (v.periodo_fim || '').slice(0, 7);
    if (mk) porMes[mk] = (porMes[mk] || 0) + (Number(v.valor) || 0);
    const cli = v.cliente_norm || '';
    if (cli) {
      compradoresSet.add(cli);
      if (!porCliente[cli]) porCliente[cli] = { valor: 0, qtd: 0, ultima: null };
      porCliente[cli].valor += Number(v.valor) || 0;
      porCliente[cli].qtd += Number(v.qtd) || 0;
      const pf = v.periodo_fim || '';
      if (pf && (!porCliente[cli].ultima || pf > porCliente[cli].ultima)) porCliente[cli].ultima = pf;
    }
  });

  const mesesOrdenados = Object.keys(porMes).sort().reverse();
  const evolucao = mesesOrdenados.slice(0, 12).map(mk => ({ mes: mk, valor: porMes[mk] })).reverse();

  const clientesMap = {};
  (state.clientes || []).forEach(c => {
    if (c.nome) clientesMap[normalizarNomeCliente(c.nome)] = c;
  });

  const topClientes = Object.entries(porCliente)
    .map(([norm, info]) => {
      const c = clientesMap[norm];
      return {
        norm,
        nome: c ? c.nome : norm,
        codigo: c ? c.codigo : '',
        cidade: c ? c.cidade : '',
        clienteId: c ? c.id : null,
        ...info
      };
    })
    .sort((a, b) => b.valor - a.valor);

  const hoje = isoDate(new Date());
  const pararam = topClientes.filter(c => {
    if (!c.ultima) return false;
    const dias = diffDias(c.ultima, hoje);
    return dias >= 60;
  });

  const ativosCarteira = (state.clientes || []).filter(c => {
    if (!filialNoEscopo(c.filialId, ui.escopoAtual)) return false;
    if (ui.modoVendedor && c.vendedor !== ui.modoVendedor) return false;
    if (!c.ultimaCompra) return false;
    const dias = diffDias(c.ultimaCompra, hoje);
    return dias < 90;
  });
  const normCompradores = compradoresSet;
  const candidatosCross = ativosCarteira
    .filter(c => !normCompradores.has(normalizarNomeCliente(c.nome)))
    .sort((a, b) => (b.valorMedioMensal || 0) - (a.valorMedioMensal || 0))
    .slice(0, 30);

  return {
    evolucao,
    topClientes: topClientes.slice(0, 15),
    pararam: pararam.slice(0, 15),
    crossSell: candidatosCross,
    totalCompradores: compradoresSet.size
  };
}

function renderProduto360Body(d, produto, mesRef) {
  const evolHtml = d.evolucao.length === 0
    ? '<div class="p360-vazio">Sem histórico.</div>'
    : d.evolucao.map(x => `
        <div class="p360-item">
          <span class="nome">${mesLabel(x.mes)}</span>
          <span class="val">${fmtBRL(x.valor)}</span>
        </div>
      `).join('');

  const topHtml = d.topClientes.length === 0
    ? '<div class="p360-vazio">Sem clientes.</div>'
    : d.topClientes.map(c => `
        <div class="p360-item">
          <div class="nome" title="${escapeHtml(c.nome)}">${escapeHtml(c.nome)}${c.cidade ? ' <span style="color:#94a3b8;">· ' + escapeHtml(c.cidade) + '</span>' : ''}</div>
          <span class="val">${fmtBRL(c.valor)}</span>
        </div>
      `).join('');

  const pararamHtml = d.pararam.length === 0
    ? '<div class="p360-vazio">Nenhum cliente parou nos últimos 60 dias.</div>'
    : d.pararam.map(c => `
        <div class="p360-item">
          <div class="nome" title="${escapeHtml(c.nome)}">${escapeHtml(c.nome)} <span style="color:#94a3b8; font-size:11px;">(últ. ${c.ultima})</span></div>
          <span class="val" style="color:var(--af-vermelho);">${fmtBRL(c.valor)}</span>
        </div>
      `).join('');

  const crossHtml = d.crossSell.length === 0
    ? '<div class="p360-vazio">Nenhum cliente ativo sem esse produto.</div>'
    : d.crossSell.map(c => `
        <div class="p360-item">
          <div class="nome" title="${escapeHtml(c.nome)}">${escapeHtml(c.nome)}</div>
          <span class="val" style="color:#16a34a;">${fmtBRL(c.valorMedioMensal || 0)}/mês</span>
        </div>
      `).join('');

  return `
    <div class="p360-grid">
      <div class="p360-card">
        <div class="p360-title">📈 Evolução (últimos 12 meses)</div>
        ${evolHtml}
      </div>
      <div class="p360-card">
        <div class="p360-title">🏆 Top clientes (${d.topClientes.length})</div>
        ${topHtml}
      </div>
    </div>
    <div class="p360-grid" style="margin-top:16px;">
      <div class="p360-card">
        <div class="p360-title" style="color:var(--af-vermelho);">🔻 Quem comprava e parou (60+ dias)</div>
        ${pararamHtml}
      </div>
      <div class="p360-card">
        <div class="p360-title" style="color:#16a34a;">🎯 Oportunidade de cross-sell</div>
        ${crossHtml}
      </div>
    </div>
  `;
}