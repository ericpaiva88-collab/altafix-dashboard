// ============================================================
// views/analise.js — Análise com subtabs YoY + MoM + Geo + Heatmap
// ============================================================

import { state, ui } from '../state.js';
import { fmtBRL, fmtNum, fmtPct, escapeHtml, normalizarNomeCliente } from '../utils.js';
import { comparativoNoEscopo, filialNoEscopo } from '../calc.js';
import { calcularDiagnosticoMoM, listarMesesComDados } from '../calc_diagnostico.js';
import { imprimirHTML } from './painel.js';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
               'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

let chartYoyInstance = null;
let chartImpactoInstance = null;
let chartGeoBarrasInstance = null;
let chartGeoLinhasInstance = null;
let subtabAtiva = 'yoy';
let visaoListas = 'clientes';

export function renderAnalise() {
  setupSubtabs();
  if (subtabAtiva === 'yoy') renderAnaliseYoY();
  else if (subtabAtiva === 'mom') renderAnaliseMoM();
  else if (subtabAtiva === 'geo') renderAnaliseGeo();
  else if (subtabAtiva === 'heatmap') renderAnaliseHeatmap();
}

function setupSubtabs() {
  const tabs = document.querySelectorAll('#analise-subtabs button');
  if (!tabs.length) return;

  tabs.forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === subtabAtiva);
    b.onclick = () => {
      subtabAtiva = b.dataset.subtab;
      tabs.forEach(x => x.classList.toggle('active', x === b));
      
      document.querySelectorAll('#tab-analise .subtab-content').forEach(c => c.style.display = 'none');
      const target = document.getElementById('analise-painel-' + subtabAtiva);
      if (target) target.style.display = 'block';

      if (subtabAtiva === 'yoy') renderAnaliseYoY();
      else if (subtabAtiva === 'mom') renderAnaliseMoM();
      else if (subtabAtiva === 'geo') renderAnaliseGeo();
      else if (subtabAtiva === 'heatmap') renderAnaliseHeatmap();
    };
  });

  document.querySelectorAll('#tab-analise .subtab-content').forEach(c => c.style.display = 'none');
  const targetInicial = document.getElementById('analise-painel-' + subtabAtiva);
  if (targetInicial) targetInicial.style.display = 'block';
}

// ============================================================
// 1. SUBTAB YoY
// ============================================================
function renderAnaliseYoY() {
  const kpiEl = document.getElementById('analise-kpis');
  const tbody = document.getElementById('tbody-ranking-leitura');
  const selVend = document.getElementById('analise-filtro-vendedor');
  const selPeriodo = document.getElementById('analise-periodo');
  if (!tbody) return;

  if (selVend && selVend.options.length <= 1) {
    let opts = '<option value="">Todo o time</option>';
    state.vendedores.filter(v => v.ativo && (v.papel === 'vendedor' || v.papel === 'diretor')).forEach(v => {
      opts += `<option value="${escapeHtml(v.nome.toUpperCase())}">${escapeHtml(v.nome)}</option>`;
    });
    selVend.innerHTML = opts;
  }

  const compOriginal = comparativoNoEscopo(ui.escopoAtual);
  const periodo = selPeriodo?.value || 'ytd';
  const mesAtual = new Date().getMonth();
  const limiteMes = periodo === 'ytd' ? mesAtual : 11;
  const vendFiltro = (selVend?.value || '').toUpperCase();
  const anoAtual = new Date().getFullYear();

  const dadosPorMes = MESES.map((nomeMes, idx) => {
    let f25 = 0, f26 = 0, p25 = 0, p26 = 0;

    const mComp = compOriginal.find(c => c.mes.toLowerCase().startsWith(nomeMes.slice(0, 3).toLowerCase()));
    if (mComp) {
      if (!vendFiltro) {
        f25 = mComp.fat2025 || 0; p25 = mComp.ped2025 || 0;
      } else if (mComp.vendedores && mComp.vendedores[vendFiltro]) {
        f25 = mComp.vendedores[vendFiltro].fat2025 || 0;
      }
    }

    const prefixo26 = anoAtual + '-' + String(idx + 1).padStart(2, '0');
    state.lancamentos.forEach(l => {
      if (l.data.indexOf(prefixo26) === 0 && filialNoEscopo(l.filialId, ui.escopoAtual)) {
        if (!vendFiltro || l.vendedor === state.vendedores.find(v => v.nome.toUpperCase() === vendFiltro)?.id) {
          f26 += (l.valor || 0); p26 += (l.pedidos || 0);
        }
      }
    });

    return { mes: nomeMes, f25, f26, p25, p26 };
  }).slice(0, limiteMes + 1);

  const t25 = dadosPorMes.reduce((s, m) => s + m.f25, 0);
  const t26 = dadosPorMes.reduce((s, m) => s + m.f26, 0);
  const ped25 = dadosPorMes.reduce((s, m) => s + m.p25, 0);
  const ped26 = dadosPorMes.reduce((s, m) => s + m.p26, 0);

  const crescRS = t26 - t25;
  const crescPct = t25 > 0 ? (crescRS / t25) * 100 : 0;
  const tk25 = ped25 > 0 ? t25 / ped25 : 0;
  const tk26 = ped26 > 0 ? t26 / ped26 : 0;
  const tkPct = tk25 > 0 ? ((tk26 - tk25) / tk25) * 100 : 0;

  kpiEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-header">FATURAMENTO (${periodo === 'ytd' ? 'YTD' : 'ANO'})</div>
      <div class="kpi-value">${fmtBRL(t26)}</div>
      <div class="kpi-hint">2025: ${fmtBRL(t25)} <span class="badge ${crescRS >= 0 ? 'ok' : 'danger'}" style="margin-left:8px;">${crescPct > 0 ? '▲' : '▼'} ${fmtPct(Math.abs(crescPct), 1)}</span></div>
    </div>
    <div class="kpi-card">
      <div class="kpi-header">PEDIDOS</div>
      <div class="kpi-value">${fmtNum(ped26, 0)}</div>
      <div class="kpi-hint">2025: ${fmtNum(ped25, 0)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-header">TICKET MÉDIO</div>
      <div class="kpi-value">${fmtBRL(tk26)}</div>
      <div class="kpi-hint">2025: ${fmtBRL(tk25)} <span class="badge ${tkPct >= 0 ? 'ok' : 'danger'}" style="margin-left:8px;">${tkPct > 0 ? '▲' : '▼'} ${fmtPct(Math.abs(tkPct), 1)}</span></div>
    </div>
  `;

  renderGraficoLinha(dadosPorMes);
  renderRankingComLeitura(dadosPorMes);
}

function renderGraficoLinha(dadosPorMes) {
  const ctx = document.getElementById('chart-yoy-line');
  if (!ctx || typeof Chart === 'undefined') return;
  if (chartYoyInstance) chartYoyInstance.destroy();

  const labels = dadosPorMes.map(c => c.mes.slice(0, 3));
  const d25 = dadosPorMes.map(c => c.f25);
  const d26 = dadosPorMes.map(c => c.f26);

  chartYoyInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: '2025', data: d25, borderColor: '#D4D1CA', backgroundColor: '#D4D1CA', borderWidth: 2, pointRadius: 4, tension: 0.3 },
        { label: '2026', data: d26, borderColor: '#0B0B0B', backgroundColor: '#0B0B0B', borderWidth: 3, pointRadius: 4, tension: 0.3 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + fmtBRL(c.parsed.y) } } },
      scales: {
        y: { beginAtZero: true, grid: { color: '#f0f0f0' }, ticks: { callback: v => 'R$ ' + (v/1000).toFixed(0) + 'k' } },
        x: { grid: { display: false } }
      }
    }
  });
}

function renderRankingComLeitura(dadosPorMes) {
  const tbody = document.getElementById('tbody-ranking-leitura');
  if (!tbody) return;

  const vendedoresMap = {};
  state.vendedores.filter(v => v.ativo && (v.papel === 'vendedor' || v.papel === 'diretor')).forEach(v => {
    vendedoresMap[v.nome.toUpperCase()] = { nome: v.nome, f25: 0, f26: 0, p25: 0, p26: 0 };
  });

  const compOriginal = comparativoNoEscopo(ui.escopoAtual);
  const anoAtual = new Date().getFullYear();
  const limiteMes = dadosPorMes.length;

  compOriginal.forEach(m => {
    const idx = MESES.findIndex(nome => m.mes.toLowerCase().startsWith(nome.slice(0, 3).toLowerCase()));
    if (idx === -1 || idx >= limiteMes) return;
    if (m.vendedores) {
      Object.keys(m.vendedores).forEach(nomeUpper => {
        const vd = m.vendedores[nomeUpper];
        if (vendedoresMap[nomeUpper]) {
          vendedoresMap[nomeUpper].f25 += (vd.fat2025 || 0);
          vendedoresMap[nomeUpper].p25 += (vd.ped2025 || 0);
        }
      });
    }
  });

  state.lancamentos.forEach(l => {
    if (l.data.indexOf(anoAtual + '-') !== 0) return;
    if (!filialNoEscopo(l.filialId, ui.escopoAtual)) return;
    const mesIdx = parseInt(l.data.slice(5, 7), 10) - 1;
    if (mesIdx >= limiteMes) return;
    const v = state.vendedores.find(x => x.id === l.vendedor);
    if (v && vendedoresMap[v.nome.toUpperCase()]) {
      vendedoresMap[v.nome.toUpperCase()].f26 += (l.valor || 0);
      vendedoresMap[v.nome.toUpperCase()].p26 += (l.pedidos || 0);
    }
  });

  let lista = Object.values(vendedoresMap).filter(v => v.f26 > 0 || v.f25 > 0);
  lista.sort((a, b) => b.f26 - a.f26);

  tbody.innerHTML = lista.map((v, i) => {
    const crescRS = v.f26 - v.f25;
    const crescPct = v.f25 > 0 ? (crescRS / v.f25) * 100 : null;
    let variacaoHtml = '<span class="badge neutral">—</span>';
    let leituraHtml = '<span style="color:#888;">Sem dados</span>';

    if (v.f25 === 0 && v.f26 > 0) {
      variacaoHtml = '<span class="badge" style="background:#E0E7FF; color:#3730A3;">NOVO</span>';
      leituraHtml = 'Sem histórico de 2025.';
    } else if (crescPct != null) {
      const isPos = crescPct >= 0;
      variacaoHtml = `<span style="font-weight:600; color:${isPos ? 'var(--af-verde)' : 'var(--af-vermelho)'}">${isPos ? '▲' : '▼'} ${fmtPct(Math.abs(crescPct), 1)}</span>`;
      if (crescPct > 15) leituraHtml = 'Crescimento forte.';
      else if (crescPct > 0) leituraHtml = 'Crescendo levemente.';
      else if (crescPct > -10) leituraHtml = 'Queda leve — monitorar.';
      else leituraHtml = 'Abaixo de 2025 — precisa de apoio.';
    }

    return `
      <tr>
        <td data-label="Vendedor"><strong>${i+1}º ${escapeHtml(v.nome)}</strong></td>
        <td class="num" data-label="2025" style="color:var(--af-t2)">${fmtBRL(v.f25)}</td>
        <td class="num" data-label="2026"><strong>${fmtBRL(v.f26)}</strong></td>
        <td class="num" data-label="Variação">${variacaoHtml}</td>
        <td class="num" data-label="Pedidos" style="color:var(--af-t2)">${v.p25} → ${v.p26}</td>
        <td data-label="Leitura" style="font-size:12px; color:var(--af-t2);">${leituraHtml}</td>
      </tr>
    `;
  }).join('');
}

// ============================================================
// 2. SUBTAB MOM
// ============================================================
function renderAnaliseMoM() {
  const selVend = document.getElementById('mom-vendedor');
  const selMes = document.getElementById('mom-mes');
  const selCidade = document.getElementById('mom-cidade');
  if (!selVend || !selMes || !selCidade) return;

  if (selVend.options.length <= 1) {
    let opts = '<option value="all">Todo o time</option>';
    state.vendedores.filter(v => v.ativo && (v.papel === 'vendedor' || v.papel === 'diretor')).forEach(v => {
      opts += `<option value="${v.id}">${escapeHtml(v.nome)}</option>`;
    });
    selVend.innerHTML = opts;
  }

  if (selCidade.options.length <= 1) {
    let cidadesSet = new Set();
    state.clientes.forEach(c => { if (c.cidade && c.cidade !== '_') cidadesSet.add(c.cidade.trim()); });
    (state.clientesImportacoes || []).forEach(ci => { if (ci.cidade && ci.cidade !== '_') cidadesSet.add(ci.cidade.trim()); });
    
    let opts = '<option value="">Todas as cidades</option>';
    Array.from(cidadesSet).sort().forEach(cid => {
      opts += `<option value="${escapeHtml(cid)}">${escapeHtml(cid)}</option>`;
    });
    selCidade.innerHTML = opts;
  }

  selVend.onchange = () => { popularMesesMoM(selVend.value); renderPainelMoM(selVend.value, selMes.value, selCidade.value); };
  selCidade.onchange = () => { renderPainelMoM(selVend.value, selMes.value, selCidade.value); };
  selMes.onchange = () => renderPainelMoM(selVend.value, selMes.value, selCidade.value);

  if (selMes.options.length === 0) popularMesesMoM(selVend.value);
  renderPainelMoM(selVend.value, selMes.value, selCidade.value);
}

function popularMesesMoM(vendedorId) {
  const selMes = document.getElementById('mom-mes');
  if (!selMes) return;
  const meses = listarMesesComDados(vendedorId);
  if (meses.length === 0) {
    selMes.innerHTML = '<option value="">Sem dados</option>';
    return;
  }
  const mesAtualSel = selMes.value;
  selMes.innerHTML = meses.map(m => {
    const [a, mm] = m.split('-');
    return `<option value="${m}">${MESES[parseInt(mm, 10) - 1]} / ${a}</option>`;
  }).join('');

  const hoje = new Date();
  const chaveHoje = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
  
  if (mesAtualSel && meses.includes(mesAtualSel)) {
    selMes.value = mesAtualSel;
  } else {
    selMes.value = meses.indexOf(chaveHoje) >= 0 ? chaveHoje : meses[0];
  }
}

function renderPainelMoM(vendedorId, mesRef, cidadeFiltro) {
  const kpiEl = document.getElementById('mom-kpis');
  const impactoEl = document.getElementById('mom-impacto-resumo');
  const perdasEl = document.getElementById('mom-perdas');
  const novosEl = document.getElementById('mom-novos');
  
  if (!kpiEl || !impactoEl) return;

  if (chartImpactoInstance) { chartImpactoInstance.destroy(); chartImpactoInstance = null; }

  if (!mesRef) {
    kpiEl.innerHTML = '<div class="kpi-card" style="grid-column:1/-1; text-align:center; color:#888; padding:24px;">Sem dados para este filtro.</div>';
    impactoEl.innerHTML = ''; if(perdasEl) perdasEl.innerHTML = ''; if(novosEl) novosEl.innerHTML = '';
    return;
  }

  const d = calcularDiagnosticoMoM(vendedorId, mesRef, cidadeFiltro);
  if (!d) return;

  if (d.semBase) {
    kpiEl.innerHTML = '<div class="kpi-card" style="grid-column:1/-1; text-align:center; padding:32px;">' +
      '<div style="font-size:16px; font-weight:600; margin-bottom:8px;">Sem base comparativa</div>' +
      '<div style="color:#888; font-size:13px;">Não há dados do mês anterior importados para este filtro.</div>' +
      '</div>';
    impactoEl.innerHTML = ''; if(perdasEl) perdasEl.innerHTML = ''; if(novosEl) novosEl.innerHTML = '';
    return;
  }

  const varCor = d.variacaoPct >= 0 ? 'var(--af-verde)' : 'var(--af-vermelho)';
  const varSinal = d.variacaoPct >= 0 ? '+' : '';
  const pctTxt = varSinal + d.variacaoPct.toFixed(1) + '%';
  const fatAtualExibir = d.ehMesCorrente ? d.fatProjetado : d.totalAt;
  
  kpiEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-header">MÊS ANTERIOR (fechado)</div>
      <div class="kpi-value">${fmtBRL(d.fatAntCompleto || d.totalAnt)}</div>
      <div class="kpi-hint">${MESES[parseInt(d.mesAnt.split('-')[1], 10) - 1]} · ${d.pedidosAnt} pedidos</div>
    </div>
    <div class="kpi-card" style="border-left:3px solid ${varCor};">
      <div class="kpi-header">${d.ehMesCorrente ? 'PROJEÇÃO DE FECHAMENTO' : 'MÊS ATUAL (realizado)'}</div>
      <div class="kpi-value" style="color:${varCor}">${fmtBRL(fatAtualExibir)}</div>
      <div class="kpi-hint">${d.ehMesCorrente ? `Realizado até hoje: ${fmtBRL(d.totalAt)}` : `${d.pedidosAt} pedidos`}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-header">VARIAÇÃO REALIZADA</div>
      <div class="kpi-value" style="color:${varCor}">${pctTxt}</div>
      <div class="kpi-hint">${d.variacaoRS >= 0 ? '+' : ''}${fmtBRL(d.variacaoRS)} · 01–${String(d.diaRef).padStart(2, '0')} do mês</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-header">META ${d.meta > 0 ? `(${d.pctMeta.toFixed(0)}%)` : ''}</div>
      <div class="kpi-value">${d.meta > 0 ? fmtBRL(d.meta) : '—'}</div>
      <div class="kpi-hint">${d.meta > 0 ? (d.pctMeta >= 100 ? 'Meta atingida 🎉' : `Faltam ${fmtBRL(Math.max(0, d.meta - fatAtualExibir))}`) : 'Sem meta para este filtro'}</div>
    </div>
  `;

  const sumCairam = d.cairam.reduce((s, c) => s + c.delta, 0);
  const sumCresceram = d.cresceram.reduce((s, c) => s + c.delta, 0);
  const numPerdidos = d.perdidos.length;
  const numCairam = d.cairam.length;
  const numNovos = d.novos.length;
  const numCresceram = d.cresceram.length;

  window._dadosMoMAtual = d;

  impactoEl.innerHTML = `
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 20px; align-items: center;">
      <div>
        <h4 style="font-size:14px; margin-bottom:16px; color:var(--af-t2);">O que nos puxou para baixo</h4>
        
        <div style="background:#FEE2E2; border-left:4px solid #dc2626; padding:12px 16px; border-radius:6px; margin-bottom:12px; cursor:pointer; transition: transform 0.1s;" onclick="window._abrirDetalheMoM('perdidos')" onmouseover="this.style.transform='scale(1.02)'" onmouseout="this.style.transform='scale(1)'">
          <div style="font-size:12px; font-weight:600; color:#991b1b; text-transform:uppercase;">Clientes Perdidos <span style="font-size:10px; font-weight:normal; text-decoration:underline; margin-left:8px;">(clique para ver)</span></div>
          <div style="font-size:20px; font-weight:800; color:#991b1b;">${fmtBRL(d.impPerdidos)}</div>
          <div style="font-size:11px; color:#991b1b;">${numPerdidos} clientes</div>
        </div>

        <div style="background:#FEE2E2; border-left:4px solid #ef4444; padding:12px 16px; border-radius:6px; cursor:pointer; transition: transform 0.1s;" onclick="window._abrirDetalheMoM('cairam')" onmouseover="this.style.transform='scale(1.02)'" onmouseout="this.style.transform='scale(1)'">
          <div style="font-size:12px; font-weight:600; color:#991b1b; text-transform:uppercase;">Clientes em Queda <span style="font-size:10px; font-weight:normal; text-decoration:underline; margin-left:8px;">(clique para ver)</span></div>
          <div style="font-size:20px; font-weight:800; color:#991b1b;">${fmtBRL(sumCairam)}</div>
          <div style="font-size:11px; color:#991b1b;">${numCairam} clientes</div>
        </div>
        
        ${d.ajusteErp !== 0 ? `<div style="font-size:10px; color:#888; margin-top:8px; text-align:right;">*Inclui ${fmtBRL(Math.abs(d.ajusteErp))} em ajustes de ERP não mapeados.</div>` : ''}
      </div>
      
      <div>
        <h4 style="font-size:14px; margin-bottom:16px; color:var(--af-t2);">O que segurou o mês</h4>
        
        <div style="background:#DCFCE7; border-left:4px solid #16a34a; padding:12px 16px; border-radius:6px; margin-bottom:12px; cursor:pointer; transition: transform 0.1s;" onclick="window._abrirDetalheMoM('novos')" onmouseover="this.style.transform='scale(1.02)'" onmouseout="this.style.transform='scale(1)'">
          <div style="font-size:12px; font-weight:600; color:#166534; text-transform:uppercase;">Novos / Reativados <span style="font-size:10px; font-weight:normal; text-decoration:underline; margin-left:8px;">(clique para ver)</span></div>
          <div style="font-size:20px; font-weight:800; color:#166534;">${fmtBRL(d.impNovos)}</div>
          <div style="font-size:11px; color:#166534;">${numNovos} clientes</div>
        </div>

        <div style="background:#DCFCE7; border-left:4px solid #22c55e; padding:12px 16px; border-radius:6px; cursor:pointer; transition: transform 0.1s;" onclick="window._abrirDetalheMoM('cresceram')" onmouseover="this.style.transform='scale(1.02)'" onmouseout="this.style.transform='scale(1)'">
          <div style="font-size:12px; font-weight:600; color:#166534; text-transform:uppercase;">Clientes em Aumento <span style="font-size:10px; font-weight:normal; text-decoration:underline; margin-left:8px;">(clique para ver)</span></div>
          <div style="font-size:20px; font-weight:800; color:#166534;">${fmtBRL(sumCresceram)}</div>
          <div style="font-size:11px; color:#166534;">${numCresceram} clientes</div>
        </div>
      </div>
    </div>
    <div style="margin-top: 24px; height: 200px;">
      <canvas id="chart-impacto-mom"></canvas>
    </div>
  `;

  let gridListas = document.getElementById('mom-grid-listas');
  let toggleEl = document.getElementById('mom-toggle-visao');

  if (!gridListas) {
    const containerPai = impactoEl.parentNode; 
    toggleEl = document.createElement('div');
    toggleEl.id = 'mom-toggle-visao';
    toggleEl.style.cssText = 'display:flex; gap:8px; margin-bottom:16px; margin-top:24px;';
    containerPai.appendChild(toggleEl);

    gridListas = document.createElement('div');
    gridListas.id = 'mom-grid-listas';
    gridListas.style.cssText = 'display:grid; grid-template-columns: 1fr 1fr; gap:20px;';
    gridListas.innerHTML = `
      <div class="card-painel" id="painel-lista-perdas">
        <div class="card-title-row" style="padding: 16px 20px; border-bottom: 1px solid #eee;">
          <h3 style="color:var(--af-vermelho);">⚠️ Clientes em Queda</h3>
          <span class="text-xs text-muted">Perdidos + reduções</span>
        </div>
        <div id="mom-perdas"></div>
      </div>
      <div class="card-painel" id="painel-lista-novos">
        <div class="card-title-row" style="padding: 16px 20px; border-bottom: 1px solid #eee;">
          <h3 style="color:var(--af-verde);">🟢 Clientes em Crescimento</h3>
          <span class="text-xs text-muted">Novos + aumentos</span>
        </div>
        <div id="mom-novos"></div>
      </div>
      <div class="card-painel" id="painel-lista-cidades-perdas" style="display:none;">
        <div class="card-title-row" style="padding: 16px 20px; border-bottom: 1px solid #eee;">
          <h3 style="color:var(--af-vermelho);">⚠️ Cidades em Queda</h3>
          <span class="text-xs text-muted">Faturamento perdido</span>
        </div>
        <div id="mom-cidades-perdas"></div>
      </div>
      <div class="card-painel" id="painel-lista-cidades-novos" style="display:none;">
        <div class="card-title-row" style="padding: 16px 20px; border-bottom: 1px solid #eee;">
          <h3 style="color:var(--af-verde);">🟢 Cidades em Crescimento</h3>
          <span class="text-xs text-muted">Faturamento ganho</span>
        </div>
        <div id="mom-cidades-novos"></div>
      </div>
    `;
    containerPai.appendChild(gridListas);
  }

  toggleEl.innerHTML = `
    <button class="chip ${visaoListas === 'clientes' ? 'active' : ''}" onclick="window._mudarVisaoMoM('clientes')">Por Cliente</button>
    <button class="chip ${visaoListas === 'cidades' ? 'active' : ''}" onclick="window._mudarVisaoMoM('cidades')">Por Cidade</button>
  `;

  document.getElementById('painel-lista-perdas').style.display = visaoListas === 'clientes' ? 'block' : 'none';
  document.getElementById('painel-lista-novos').style.display = visaoListas === 'clientes' ? 'block' : 'none';
  document.getElementById('painel-lista-cidades-perdas').style.display = visaoListas === 'cidades' ? 'block' : 'none';
  document.getElementById('painel-lista-cidades-novos').style.display = visaoListas === 'cidades' ? 'block' : 'none';

  document.getElementById('mom-perdas').innerHTML = renderListaClientes([...d.perdidos, ...d.cairam], 'Nenhum cliente perdido ou em queda.', 'neg');
  document.getElementById('mom-novos').innerHTML = renderListaClientes([...d.novos, ...d.cresceram], 'Nenhum cliente novo ou em crescimento.', 'pos');
  document.getElementById('mom-cidades-perdas').innerHTML = renderListaCidades(d.cidadesQueda, 'Nenhuma cidade em queda.', 'neg');
  document.getElementById('mom-cidades-novos').innerHTML = renderListaCidades(d.cidadesCrescimento, 'Nenhuma cidade em crescimento.', 'pos');

  renderImpactoChart(d, sumCairam, sumCresceram);

  const btnRelatorio = document.getElementById('btn-relatorio-mom');
  if (btnRelatorio) {
    btnRelatorio.onclick = () => {
      const mesNome = MESES[parseInt(mesRef.split('-')[1], 10) - 1];
      const nomeVendedor = vendedorId === 'all' ? 'Todo o Time' : state.vendedores.find(v => v.id === vendedorId)?.nome;
      const nomeCidade = cidadeFiltro ? cidadeFiltro : 'Todas as Cidades';
      
      const subTitulo = `Mês: ${mesNome} / ${mesRef.split('-')[0]} | Vendedor: ${nomeVendedor} | Cidade: ${nomeCidade}`;
      
      let html = '';

      html += `<table style="margin-bottom: 20px;">
        <thead>
          <tr>
            <th style="background:#f1f5f9; color:#333; text-align:center;">Mês Anterior</th>
            <th style="background:#f1f5f9; color:#333; text-align:center;">Projeção Atual</th>
            <th style="background:#f1f5f9; color:#333; text-align:center;">Variação</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="text-align:center; font-size:14px; font-weight:bold;">${fmtBRL(d.totalAnt)}</td>
            <td style="text-align:center; font-size:14px; font-weight:bold; color:${d.variacaoRS >= 0 ? '#16A34A' : '#DC2626'}">${fmtBRL(fatAtualExibir)}</td>
            <td style="text-align:center; font-size:14px; font-weight:bold; color:${d.variacaoRS >= 0 ? '#16A34A' : '#DC2626'}">
              ${d.variacaoRS >= 0 ? '▲' : '▼'} ${d.variacaoPct.toFixed(1)}%
            </td>
          </tr>
        </tbody>
      </table>`;

      html += `<div style="display:flex; justify-content:space-between; margin-bottom: 20px;">
        <div style="width:48%; border:1px solid #eee; padding:10px; border-radius:6px;">
          <h4 style="color:#DC2626; margin-bottom:5px;">O que puxou para baixo</h4>
          <p style="margin:2px 0; font-size:11px;">Clientes Perdidos: <b>${fmtBRL(d.impPerdidos)}</b></p>
          <p style="margin:2px 0; font-size:11px;">Clientes em Queda: <b>${fmtBRL(sumCairam)}</b></p>
        </div>
        <div style="width:48%; border:1px solid #eee; padding:10px; border-radius:6px;">
          <h4 style="color:#16A34A; margin-bottom:5px;">O que segurou o mês</h4>
          <p style="margin:2px 0; font-size:11px;">Novos / Reativados: <b>${fmtBRL(d.impNovos)}</b></p>
          <p style="margin:2px 0; font-size:11px;">Clientes em Aumento: <b>${fmtBRL(sumCresceram)}</b></p>
        </div>
      </div>`;

      const topQuedas = [...d.perdidos, ...d.cairam].slice(0, 5);
      if (topQuedas.length > 0) {
        html += `<h4 style="color:#DC2626; margin: 15px 0 5px 0;">Top 5 Clientes em Queda</h4>`;
        html += `<table><thead><tr><th>Cliente</th><th>Cidade</th><th class="num">Valor Perdido</th></tr></thead><tbody>`;
        topQuedas.forEach(c => {
          html += `<tr><td>${c.nome}</td><td>${c.cidade || '—'}</td><td class="num" style="color:#DC2626; font-weight:bold;">${fmtBRL(c.delta)}</td></tr>`;
        });
        html += `</tbody></table>`;
      }

      const topCrescimento = [...d.novos, ...d.cresceram].slice(0, 5);
      if (topCrescimento.length > 0) {
        html += `<h4 style="color:#16A34A; margin: 15px 0 5px 0;">Top 5 Clientes em Crescimento</h4>`;
        html += `<table><thead><tr><th>Cliente</th><th>Cidade</th><th class="num">Valor Ganho</th></tr></thead><tbody>`;
        topCrescimento.forEach(c => {
          html += `<tr><td>${c.nome}</td><td>${c.cidade || '—'}</td><td class="num" style="color:#16A34A; font-weight:bold;">+${fmtBRL(c.delta)}</td></tr>`;
        });
        html += `</tbody></table>`;
      }
      
      if (d.cidadesQueda.length > 0 || d.cidadesCrescimento.length > 0) {
        html += `<h4 style="margin: 20px 0 5px 0;">Destaques por Cidade</h4>`;
        html += `<table><thead><tr><th>Cidade</th><th>Status</th><th class="num">Variação</th></tr></thead><tbody>`;
        
        d.cidadesQueda.slice(0, 3).forEach(c => {
          html += `<tr><td>${c.nome}</td><td style="color:#DC2626;">Em Queda</td><td class="num" style="color:#DC2626; font-weight:bold;">${fmtBRL(c.delta)}</td></tr>`;
        });
        d.cidadesCrescimento.slice(0, 3).forEach(c => {
          html += `<tr><td>${c.nome}</td><td style="color:#16A34A;">Crescimento</td><td class="num" style="color:#16A34A; font-weight:bold;">+${fmtBRL(c.delta)}</td></tr>`;
        });
        
        html += `</tbody></table>`;
      }

      imprimirHTML(`Relatório Executivo - ${mesNome}`, subTitulo, html);
    };
  }
}

window._mudarVisaoMoM = function(novaVisao) {
   visaoListas = novaVisao;
   const selVend = document.getElementById('mom-vendedor');
   const selMes = document.getElementById('mom-mes');
   const selCidade = document.getElementById('mom-cidade');
   renderPainelMoM(selVend.value, selMes.value, selCidade.value);
};

function renderListaCidades(lista, vazio, tipo) {
  if (!lista || lista.length === 0) {
    return `<div style="padding:16px; text-align:center; color:#888; font-size:12px;">${vazio}</div>`;
  }
  
  return `<div class="ficha-lista" style="max-height: 400px;">${lista.slice(0, 10).map(c => {
    const sinal = c.delta >= 0 ? '+' : '';
    const cor = c.delta >= 0 ? 'var(--af-verde)' : 'var(--af-vermelho)';
    
    return `<div class="ficha-lista-item">
      <div>
        <div class="nome">${escapeHtml(c.nome)}</div>
        <div class="detalhe">De ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}</div>
      </div>
      <div class="valor" style="color:${cor};">${sinal}${fmtBRL(c.delta)}</div>
    </div>`;
  }).join('')}</div>`;
}

function renderListaClientes(lista, vazio, tipo) {
  const listaVisivel = (lista || []).filter(c => !c.isAjuste);
  
  if (listaVisivel.length === 0) {
    return `<div style="padding:16px; text-align:center; color:#888; font-size:12px;">${vazio}</div>`;
  }
  
  return `<div class="ficha-lista" style="max-height: 400px;">${listaVisivel.slice(0, 10).map(c => {
    const delta = c.delta;
    const sinal = delta >= 0 ? '+' : '';
    const cor = delta >= 0 ? 'var(--af-verde)' : 'var(--af-vermelho)';
    
    let detalhe = '';
    const isMigrou = c.nome.indexOf('(Migrou p/') >= 0;

    if (tipo === 'neg') {
      if (c.valorAtual === 0) {
        detalhe = isMigrou ? `⚠️ Carteira transferida.` : `Não comprou de ninguém.`;
      } else {
        detalhe = `Caiu de ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}`;
      }
    } else if (tipo === 'pos') {
      if (c.valorAnterior === 0) {
          detalhe = c.isRecuperado ? `Reativado.` : `Novo cliente.`;
      }
      else detalhe = `Aumentou de ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}`;
    }

    const nomeExibicao = c.nome.replace(/\s*\(Migrou p\/.*\)$/, '');
    const codCidade = `<span style="color:#888;font-size:11px;">${c.codigo ? `[${c.codigo}] ` : ''}${c.cidade ? `- ${c.cidade}` : ''}</span>`;

    return `<div class="ficha-lista-item">
      <div>
        <div class="nome">${escapeHtml(nomeExibicao)} ${codCidade}</div>
        <div class="detalhe" style="${isMigrou ? 'color:var(--af-amarelo); font-weight:600;' : ''}">${detalhe}</div>
      </div>
      <div class="valor" style="color:${cor};">${sinal}${fmtBRL(delta)}</div>
    </div>`;
  }).join('')}</div>`;
}

function renderImpactoChart(d, sumCairam, sumCresceram) {
  const ctx = document.getElementById('chart-impacto-mom');
  if (!ctx || typeof Chart === 'undefined') return;

  const labels = ['Perdidos', 'Queda', 'Novos', 'Aumento'];
  const data = [d.impPerdidos, sumCairam, d.impNovos, sumCresceram];
  const cores = ['#dc2626', '#ef4444', '#16a34a', '#22c55e'];

  chartImpactoInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: cores,
        borderRadius: 4,
        barThickness: 24
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (c) => {
              const val = c.raw;
              return 'Impacto: ' + (val > 0 ? '+' : '') + fmtBRL(val);
            }
          }
        }
      },
      scales: {
        x: { 
          grid: { color: '#f0f0f0' }, 
          ticks: { callback: v => 'R$ ' + (v / 1000).toFixed(0) + 'k' } 
        },
        y: { 
          grid: { display: false }, 
          ticks: { font: { weight: '600' }, color: '#475569' } 
        }
      }
    }
  });
}

window._abrirDetalheMoM = function(tipo) {
  const d = window._dadosMoMAtual;
  if (!d) return;

  let listaOriginal = [];
  let titulo = '';
  let corTitulo = '';

  if (tipo === 'perdidos') {
    listaOriginal = d.perdidos;
    titulo = 'Clientes Perdidos (Zeraram)';
    corTitulo = 'var(--af-vermelho)';
  } else if (tipo === 'cairam') {
    listaOriginal = d.cairam;
    titulo = 'Clientes em Queda';
    corTitulo = 'var(--af-vermelho)';
  } else if (tipo === 'novos') {
    listaOriginal = d.novos;
    titulo = 'Novos / Reativados';
    corTitulo = 'var(--af-verde)';
  } else if (tipo === 'cresceram') {
    listaOriginal = d.cresceram;
    titulo = 'Clientes em Aumento';
    corTitulo = 'var(--af-verde)';
  }

  const lista = (listaOriginal || []).filter(c => !c.isAjuste);

  if (lista.length === 0) {
    toast('Nenhum cliente para exibir nesta categoria.');
    return;
  }

  const listaHtml = lista.map(c => {
    const delta = c.delta;
    const sinal = delta >= 0 ? '+' : '';
    const cor = delta >= 0 ? 'var(--af-verde)' : 'var(--af-vermelho)';
    
    const isMigrou = c.nome.indexOf('(Migrou p/') >= 0;
    let detalhe = '';
    let corDetalhe = '#888';

    if (c.valorAtual === 0) {
      detalhe = isMigrou ? `Carteira transferida para outro vendedor` : `Não comprou neste mês (Churn real)`;
      corDetalhe = isMigrou ? 'var(--af-amarelo)' : 'var(--af-vermelho)';
    } else if (c.valorAnterior === 0) {
      detalhe = c.isRecuperado ? `Reativado.` : `Novo cliente.`;
    } else {
      detalhe = `Faturamento caiu de ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}`;
    }

    const nomeExibicao = c.nome.replace(/\s*\(Migrou p\/.*\)$/, '');
    const vendedorMigrou = isMigrou ? `<span style="background:var(--af-amarelo-bg); color:var(--af-amarelo); padding:2px 6px; border-radius:4px; font-size:10px; font-weight:700; margin-left:8px;">TRANSFERIDO</span>` : '';
    const codCidade = `<span style="color:#888;font-size:11px;">${c.codigo ? `[${c.codigo}] ` : ''}${c.cidade ? `- ${c.cidade}` : ''}</span>`;

    return `<div class="ficha-lista-item" style="padding: 16px 24px;">
      <div>
        <div class="nome" style="display:flex; align-items:center;">
          ${escapeHtml(nomeExibicao)} ${codCidade} ${vendedorMigrou}
        </div>
        <div class="detalhe" style="color:${corDetalhe}; margin-top:4px;">${detalhe}</div>
      </div>
      <div class="valor" style="color:${cor}; font-size:14px;">${sinal}${fmtBRL(delta)}</div>
    </div>`;
  }).join('');

  let modal = document.getElementById('modal-detalhe-mom');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-detalhe-mom';
    modal.className = 'modal';
    modal.innerHTML = '<div class="modal-content" style="max-width:600px; padding:0; display:flex; flex-direction:column; max-height:85vh; border-radius:8px; overflow:hidden;"></div>';
    document.body.appendChild(modal);
  }

  modal.querySelector('.modal-content').innerHTML = `
    <div style="padding:20px 24px; border-bottom:1px solid #eee; display:flex; justify-content:space-between; align-items:center; background:#FAFAFA;">
      <h3 style="font-size:16px; color:${corTitulo}; display:flex; align-items:center; gap:8px;">
        ${titulo} <span class="badge neutral" style="font-size:12px;">${lista.length}</span>
      </h3>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-sm btn-primary" onclick="window._imprimirListaMoM('${tipo}')">🖨️ Imprimir Lista</button>
        <button class="btn btn-sm" onclick="document.getElementById('modal-detalhe-mom').classList.remove('show')">Fechar</button>
      </div>
    </div>
    <div class="ficha-lista" style="flex:1; overflow-y:auto; border:none; border-radius:0;">
      ${listaHtml}
    </div>
  `;

  modal.classList.add('show');
  modal.onclick = e => { if (e.target.id === 'modal-detalhe-mom') modal.classList.remove('show'); };
};

window._imprimirListaMoM = function(tipo) {
  const d = window._dadosMoMAtual;
  if (!d) return;

  let listaOriginal = [];
  let titulo = '';

  if (tipo === 'perdidos') { listaOriginal = d.perdidos; titulo = 'Clientes Perdidos (Zeraram)'; }
  else if (tipo === 'cairam') { listaOriginal = d.cairam; titulo = 'Clientes em Queda'; }
  else if (tipo === 'novos') { listaOriginal = d.novos; titulo = 'Novos / Reativados'; }
  else if (tipo === 'cresceram') { listaOriginal = d.cresceram; titulo = 'Clientes em Aumento'; }

  const lista = (listaOriginal || []).filter(c => !c.isAjuste);
  const selVend = document.getElementById('mom-vendedor');
  const selMes = document.getElementById('mom-mes');
  const selCidade = document.getElementById('mom-cidade');
  
  const mesNome = MESES[parseInt(selMes.value.split('-')[1], 10) - 1];
  const nomeVendedor = selVend.value === 'all' ? 'Todo o Time' : state.vendedores.find(v => v.id === selVend.value)?.nome;
  const nomeCidade = selCidade.value ? selCidade.value : 'Todas as Cidades';
  const subTitulo = `Mês: ${mesNome} | Vendedor: ${nomeVendedor} | Cidade: ${nomeCidade}`;

  let html = '<table><thead><tr>';
  html += '<th>CLIENTE</th><th>CIDADE</th><th class="num">VARIAÇÃO</th>';
  html += '</tr></thead><tbody>';

  lista.forEach(c => {
    const nomeExibicao = c.nome.replace(/\s*\(Migrou p\/.*\)$/, '');
    const codTxt = c.codigo ? `[${c.codigo}] ` : '';
    const isMigrou = c.nome.indexOf('(Migrou p/') >= 0;
    const motivo = isMigrou ? ' (Transferido)' : (c.isRecuperado ? ' (Reativado)' : '');
    
    html += '<tr>';
    html += `<td><strong>${codTxt}${escapeHtml(nomeExibicao)}</strong>${motivo}</td>`;
    html += `<td>${c.cidade || '—'}</td>`;
    html += `<td class="num" style="color:${c.delta >= 0 ? '#16A34A' : '#DC2626'}; font-weight:bold;">${c.delta > 0 ? '+' : ''}${fmtBRL(c.delta)}</td>`;
    html += '</tr>';
  });

  html += '</tbody></table>';
  imprimirHTML(titulo, subTitulo, html);
};

// ============================================================
// 3. SUBTAB INTELIGÊNCIA GEOGRÁFICA (ATUALIZADA)
// ============================================================

// FUNÇÕES AUXILIARES DE PERÍODO
function getMesesRange(mesStr, tipo) {
    const [ano, mes] = mesStr.split('-').map(Number);
    let startMes = 1, endMes = 12;
    
    if (tipo === 'mes') { startMes = mes; endMes = mes; }
    else if (tipo === 'trimestre') {
        const q = Math.ceil(mes / 3);
        startMes = (q - 1) * 3 + 1;
        endMes = q * 3;
    } else if (tipo === 'semestre') {
        const s = Math.ceil(mes / 6);
        startMes = (s - 1) * 6 + 1;
        endMes = s * 6;
    }
    
    const res = [];
    for (let m = startMes; m <= endMes; m++) {
        res.push(ano + '-' + String(m).padStart(2, '0'));
    }
    return res;
}

function getMesesAnterior(mesStr, tipo) {
    const [ano, mes] = mesStr.split('-').map(Number);
    let prevAno = ano, prevMes = mes;
    
    if (tipo === 'mes') { prevMes--; if (prevMes === 0) { prevMes = 12; prevAno--; } }
    else if (tipo === 'trimestre') { prevMes -= 3; if (prevMes <= 0) { prevMes += 12; prevAno--; } }
    else if (tipo === 'semestre') { prevMes -= 6; if (prevMes <= 0) { prevMes += 12; prevAno--; } }
    else if (tipo === 'ano') { prevAno--; }
    
    return getMesesRange(prevAno + '-' + String(prevMes).padStart(2, '0'), tipo);
}

function renderAnaliseGeo() {
  const selMes = document.getElementById('geo-mes');
  const selTipo = document.getElementById('geo-periodo-tipo');
  const selCidade = document.getElementById('geo-cidade');
  if (!selMes || !selTipo || !selCidade) return;

  // Popular selects na primeira vez
  if (selMes.options.length === 0) {
    let opts = '';
    const hj = new Date();
    for (let i = 0; i < 12; i++) { // Aumentei para 12 meses
      const d = new Date(hj.getFullYear(), hj.getMonth() - i, 1);
      const val = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      const label = d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' }).toUpperCase();
      opts += `<option value="${val}">${label}</option>`;
    }
    selMes.innerHTML = opts;

    let cidadesSet = new Set();
    state.clientes.forEach(c => { if (c.cidade && c.cidade !== '_' && normalizarNomeCliente(c.cidade) !== 'SEM CIDADE') cidadesSet.add(c.cidade.trim()); });
    (state.clientesImportacoes || []).forEach(ci => { if (ci.cidade && ci.cidade !== '_' && normalizarNomeCliente(ci.cidade) !== 'SEM CIDADE') cidadesSet.add(ci.cidade.trim()); });
    
    let optsC = '<option value="">Todas as cidades</option>';
    Array.from(cidadesSet).sort().forEach(cid => {
      optsC += `<option value="${escapeHtml(cid)}">${escapeHtml(cid)}</option>`;
    });
    selCidade.innerHTML = optsC;
  }
  
  if (selMes.dataset.hasListener !== 'true') {
    selMes.onchange = () => renderAnaliseGeo();
    selTipo.onchange = () => renderAnaliseGeo();
    selCidade.onchange = () => renderAnaliseGeo();
    selMes.dataset.hasListener = 'true';
  }

  const mesRef = selMes.value;
  const tipo = selTipo.value;
  const cidadeFiltro = selCidade.value;

  const mesesAt = getMesesRange(mesRef, tipo);
  const mesesAnt = getMesesAnterior(mesRef, tipo);

  const cidadesAt = {};
  const cidadesAnt = {};

  // OTIMIZAÇÃO E CORREÇÃO "SEM CIDADE"
  const clientesPorNomeNorm = {};
  state.clientes.forEach(c => {
    if (c.nome) clientesPorNomeNorm[normalizarNomeCliente(c.nome)] = c;
  });

  const clientesPorCidade = {};
  state.clientes.forEach(c => {
    const cid = c.cidade || 'MARABÁ'; // fallback
    const cidNorm = normalizarNomeCliente(cid);
    clientesPorCidade[cidNorm] = (clientesPorCidade[cidNorm] || 0) + 1;
  });

  const ci = state.clientesImportacoes || [];
  
  if (ci.length > 0) {
    ci.forEach(r => {
      if (!r.periodoIni) return;
      const pIni = r.periodoIni.slice(0, 7);
      
      let cid = r.cidade;
      // CORREÇÃO AQUI: Se está vazio, é '_', ou é "Sem Cidade", vira Marabá
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') {
          const cli = clientesPorNomeNorm[normalizarNomeCliente(r.nome)];
          cid = (cli && cli.cidade) ? cli.cidade : 'MARABÁ';
      }
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') cid = 'MARABÁ';
      
      if (cidadeFiltro && normalizarNomeCliente(cid) !== normalizarNomeCliente(cidadeFiltro)) return;

      if (mesesAt.includes(pIni)) cidadesAt[cid] = (cidadesAt[cid] || 0) + (r.valor || 0);
      if (mesesAnt.includes(pIni)) cidadesAnt[cid] = (cidadesAnt[cid] || 0) + (r.valor || 0);
    });
  } else {
    // Fallback para state.cidades
    state.cidades.forEach(c => {
        if (!c.mesKey) return;
        let cid = c.nome;
        if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') cid = 'MARABÁ';
        if (cidadeFiltro && normalizarNomeCliente(cid) !== normalizarNomeCliente(cidadeFiltro)) return;

        if (mesesAt.includes(c.mesKey)) cidadesAt[cid] = (cidadesAt[cid] || 0) + (c.totalValor || 0);
        if (mesesAnt.includes(c.mesKey)) cidadesAnt[cid] = (cidadesAnt[cid] || 0) + (c.totalValor || 0);
    });
  }

  const arrayCidades = Object.keys(cidadesAt).map(nome => ({
    nome,
    valor: cidadesAt[nome],
    anterior: cidadesAnt[nome] || 0,
    delta: cidadesAt[nome] - (cidadesAnt[nome] || 0)
  })).sort((a, b) => b.valor - a.valor).slice(0, 10);

  // Ajusta o título se estiver filtrado
  const tituloBarras = document.getElementById('geo-titulo-barras');
  if (tituloBarras) {
      tituloBarras.textContent = cidadeFiltro ? `Faturamento: ${cidadeFiltro}` : 'Top 10 Cidades (Faturamento)';
  }

  // Gráfico de Barras
  const ctxBar = document.getElementById('chart-geo-barras');
  if (ctxBar && typeof Chart !== 'undefined') {
    if (chartGeoBarrasInstance) chartGeoBarrasInstance.destroy();
    
    chartGeoBarrasInstance = new Chart(ctxBar, {
      type: 'bar',
      data: {
        labels: arrayCidades.map(c => c.nome),
        datasets: [{
          label: 'Faturamento',
          data: arrayCidades.map(c => c.valor),
          backgroundColor: arrayCidades.map(c => c.delta >= 0 ? '#16a34a' : '#dc2626'),
          borderRadius: 4
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { 
          y: { ticks: { callback: v => 'R$ ' + (v/1000).toFixed(0) + 'k' } },
          x: { grid: { display: false } }
        }
      }
    });
  }

  // Gráfico de Evolução (Top 3 Cidades)
  const top3 = arrayCidades.slice(0, 3).map(c => c.nome);
  const labelsMeses = [];
  const datasetsLinhas = top3.map((nome, i) => ({
    label: nome,
    data: [],
    borderColor: ['#2563eb', '#f59e0b', '#10b981'][i],
    tension: 0.3,
    borderWidth: 2
  }));

  const historicoCidades = {};
  if (ci.length > 0) {
    ci.forEach(r => {
      if (!r.periodoIni) return;
      const mk = r.periodoIni.slice(0, 7);
      let cid = r.cidade;
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') {
        const cli = clientesPorNomeNorm[normalizarNomeCliente(r.nome)];
        cid = (cli && cli.cidade) ? cli.cidade : 'MARABÁ';
      }
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') cid = 'MARABÁ';
      
      if (cidadeFiltro && normalizarNomeCliente(cid) !== normalizarNomeCliente(cidadeFiltro)) return;

      if (!historicoCidades[cid]) historicoCidades[cid] = {};
      historicoCidades[cid][mk] = (historicoCidades[cid][mk] || 0) + (r.valor || 0);
    });
  } else {
    state.cidades.forEach(c => {
      if (!c.mesKey) return;
      let cid = c.nome;
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') cid = 'MARABÁ';
      if (cidadeFiltro && normalizarNomeCliente(cid) !== normalizarNomeCliente(cidadeFiltro)) return;

      if (!historicoCidades[cid]) historicoCidades[cid] = {};
      historicoCidades[cid][c.mesKey] = (historicoCidades[cid][c.mesKey] || 0) + (c.totalValor || 0);
    });
  }

  // Mostrar os últimos 6 meses no gráfico de linha (ou os meses do período se for menor)
  let labelsLine = [];
  let numMeses = tipo === 'mes' ? 6 : (tipo === 'trimestre' ? 3 : (tipo === 'semestre' ? 6 : 12));
  
  // Se for período específico (trimestre/ano), mostramos os meses daquele período.
  // Mas para manter uma visão de "Evolução", vou pegar os últimos N meses até o mês de referência.
  const [anoRef, mesRefNum] = mesRef.split('-').map(Number);
  for (let i = numMeses - 1; i >= 0; i--) {
    const d = new Date(anoRef, mesRefNum - 1 - i, 1);
    const mk = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    labelsLine.push({ label: d.toLocaleString('pt-BR', { month: 'short' }).toUpperCase(), mk });
  }

  labelsLine.forEach(item => {
    top3.forEach((nome, idx) => {
      const val = (historicoCidades[nome] && historicoCidades[nome][item.mk]) ? historicoCidades[nome][item.mk] : 0;
      datasetsLinhas[idx].data.push(val);
    });
  });

  const ctxLine = document.getElementById('chart-geo-linhas');
  if (ctxLine && typeof Chart !== 'undefined') {
    if (chartGeoLinhasInstance) chartGeoLinhasInstance.destroy();
    
    chartGeoLinhasInstance = new Chart(ctxLine, {
      type: 'line',
      data: { labels: labelsLine.map(l => l.label), datasets: datasetsLinhas },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } } },
        scales: { 
          y: { ticks: { callback: v => 'R$ ' + (v/1000).toFixed(0) + 'k' } },
          x: { grid: { display: false } }
        }
      }
    });
  }

  // Tabela de Risco/Oportunidade
  const tbody = document.getElementById('tbody-geo-tabela');
  if (tbody) {
    const todasCidades = Array.from(new Set([...Object.keys(cidadesAt), ...Object.keys(cidadesAnt)]));
    
    const tabelaDados = todasCidades.map(nome => {
      const valor = cidadesAt[nome] || 0;
      const anterior = cidadesAnt[nome] || 0;
      const delta = valor - anterior;
      const clientes = clientesPorCidade[normalizarNomeCliente(nome)] || 0;
      return { nome, valor, anterior, delta, clientes };
    }).filter(c => Math.abs(c.delta) > 0).sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta));

    if (tabelaDados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:20px; color:#888;">Nenhuma variação encontrada para este filtro.</td></tr>';
    } else {
        tbody.innerHTML = tabelaDados.map(c => {
          const isCresc = c.delta > 0;
          const cor = isCresc ? 'var(--af-verde)' : 'var(--af-vermelho)';
          const status = isCresc ? '🟢 Oportunidade / Crescimento' : '🔴 Risco / Queda';
          
          return `
            <tr>
              <td><strong>${escapeHtml(c.nome)}</strong></td>
              <td class="num">${fmtBRL(c.anterior)}</td>
              <td class="num">${fmtBRL(c.valor)}</td>
              <td class="num" style="color:${cor}; font-weight:bold;">${isCresc ? '+' : ''}${fmtBRL(c.delta)}</td>
              <td class="num">${c.clientes}</td>
              <td>${status}</td>
            </tr>
          `;
        }).join('');
    }
  }
}

// ============================================================
// 4. SUBTAB MAPA DE CALOR
// ============================================================
function renderAnaliseHeatmap() {
  const selAno = document.getElementById('heatmap-ano');
  if (!selAno) return;

  if (selAno.options.length === 0) {
    const hj = new Date();
    let opts = '';
    for (let i = 0; i < 3; i++) {
      const val = hj.getFullYear() - i;
      opts += `<option value="${val}">${val}</option>`;
    }
    selAno.innerHTML = opts;
  }
  
  if (selAno.dataset.hasListener !== 'true') {
    selAno.onchange = () => renderAnaliseHeatmap();
    selAno.dataset.hasListener = 'true';
  }

  const ano = parseInt(selAno.value, 10);
  const meses = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
  
  const vendedores = state.vendedores.filter(v => {
    if (v.papel === 'administrativo') return false;
    if (v.ativo) return true;
    return state.lancamentos.some(l => l.vendedor === v.id && l.data.startsWith(ano + '-'));
  });

  const matriz = {};
  vendedores.forEach(v => { matriz[v.id] = Array(12).fill(0); });

  let maxVal = 0;
  state.lancamentos.forEach(l => {
    if (!l.data.startsWith(ano + '-')) return;
    if (!matriz[l.vendedor]) return;
    const m = parseInt(l.data.slice(5, 7), 10) - 1;
    matriz[l.vendedor][m] += (l.valor || 0);
    if (matriz[l.vendedor][m] > maxVal) maxVal = matriz[l.vendedor][m];
  });

  vendedores.sort((a, b) => {
    const totalA = matriz[a.id].reduce((s, v) => s + v, 0);
    const totalB = matriz[b.id].reduce((s, v) => s + v, 0);
    return totalB - totalA;
  });

  const table = document.getElementById('tabela-heatmap');
  if (!table) return;

  let html = '<thead><tr><th style="width: 200px; text-align: left; padding: 8px;">VENDEDOR</th>';
  meses.forEach(m => { html += `<th>${m}</th>`; });
  html += '</tr></thead><tbody>';

  vendedores.forEach(v => {
    html += `<tr><td class="heatmap-row-header">${escapeHtml(v.nome)}</td>`;
    for (let i = 0; i < 12; i++) {
      const val = matriz[v.id][i];
      const opacidade = maxVal > 0 ? Math.max(0.05, val / maxVal) : 0.05;
      const bg = val > 0 ? `rgba(11, 11, 11, ${opacidade})` : 'rgba(241, 245, 249, 1)';
      const corTexto = opacidade > 0.4 ? '#fff' : '#64748b';
      const displayVal = val > 0 ? (val >= 1000 ? (val/1000).toFixed(0) + 'k' : val.toFixed(0)) : '-';

      html += `
        <td>
          <div class="heatmap-cell" style="background:${bg}; color:${corTexto};" title="${v.nome} em ${meses[i]}: ${fmtBRL(val)}">
            ${displayVal}
          </div>
        </td>
      `;
    }
    html += '</tr>';
  });

  html += '</tbody>';
  table.innerHTML = html;
}