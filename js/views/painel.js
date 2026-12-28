// ============================================================
// views/painel.js — Cockpit Comercial (Mês e Período)
// ============================================================

import { state, ui, session } from '../state.js';
import { fmtBRL, fmtPct, escapeHtml, isoDate, inicioSemana, diffDias, copiarTexto, abrirWhatsApp, normalizarNomeCliente, toast } from '../utils.js';
import {
  mesRefAtual, calcFilial, calcVendedor, calcDiasUteisNoMes, calcDiasUteisDecorridos, escopoNome, filialNoEscopo, vendedoresNoEscopo, getMetaVendedor, calcPeriodo, calcVendedorPeriodo, ehDiaUtil,
  empresaDoEscopo, tituloEscopo, escopoEhAutoCenterPuro
} from '../calc.js';

let chartMetaInstance = null;

export function renderPainel() {
  const modo = ui.cockpitModo || 'mes';
  const btnMes = document.getElementById('btn-filtro-mes');
  const btnPeriodo = document.getElementById('btn-filtro-periodo');
  const selMes = document.getElementById('painel-mes-select');
  const divPeriodo = document.getElementById('painel-periodo-custom');
  
  // SKELETON LOADING
  const kpiEls = document.querySelectorAll('.grid-kpis .kpi-value, .grid-kpis .numero-grande');
  kpiEls.forEach(el => { el.classList.add('skeleton', 'skeleton-text'); });

  setTimeout(() => {
    kpiEls.forEach(el => { el.classList.remove('skeleton', 'skeleton-text'); });
    
    if (modo === 'mes') {
      if (btnMes) { btnMes.style.background = '#fff'; btnMes.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)'; btnMes.style.color = 'var(--af-t1)'; }
      if (btnPeriodo) { btnPeriodo.style.background = 'transparent'; btnPeriodo.style.boxShadow = 'none'; btnPeriodo.style.color = 'var(--af-t3)'; }
      if (selMes) selMes.style.display = 'block';
      if (divPeriodo) divPeriodo.style.display = 'none';
      
      renderPainelMes();
    } else {
      if (btnPeriodo) { btnPeriodo.style.background = '#fff'; btnPeriodo.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)'; btnPeriodo.style.color = 'var(--af-t1)'; }
      if (btnMes) { btnMes.style.background = 'transparent'; btnMes.style.boxShadow = 'none'; btnMes.style.color = 'var(--af-t3)'; }
      if (selMes) selMes.style.display = 'none';
      if (divPeriodo) divPeriodo.style.display = 'flex';
      
      if (!ui.cockpitDataIni) { const d = new Date(); d.setDate(1); ui.cockpitDataIni = isoDate(d); }
      if (!ui.cockpitDataFim) { ui.cockpitDataFim = isoDate(new Date()); }
      
      const elIni = document.getElementById('painel-data-ini');
      const elFim = document.getElementById('painel-data-fim');
      if (elIni) elIni.value = ui.cockpitDataIni;
      if (elFim) elFim.value = ui.cockpitDataFim;
      
      renderPainelPeriodo(ui.cockpitDataIni, ui.cockpitDataFim);
    }
  }, 200); // 200ms de animação
}

function renderPainelMes() {
  const ref = mesRefAtual(ui.escopoAtual);
  const a = ref.ano, m = ref.mes;

  const isModoVendedor = !!ui.modoVendedor;
  let vendedorFoco = null;
  let f = null;

  if (isModoVendedor) vendedorFoco = state.vendedores.find(v => v.id === ui.modoVendedor);

  if (vendedorFoco) f = calcVendedor(vendedorFoco, a, m);
  else f = calcFilial(a, m, ui.escopoAtual);

  const faturado = isModoVendedor ? f.faturado : f.faturadoTotal;
  const meta = isModoVendedor ? f.meta : f.metaTotal;
  const falta = isModoVendedor ? Math.max(0, meta - faturado) : f.falta;
  const projecao = f.projecao;
  const porDia = isModoVendedor ? f.metaDia : f.porDia;
  const pctMeta = meta > 0 ? (faturado / meta) * 100 : 0;
  const diasFaltam = f.diasFaltam;
  let status = f.status;

  const tituloEl = document.getElementById('painel-titulo');
  if (tituloEl) {
    const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    tituloEl.textContent = isModoVendedor
      ? `${empresaDoEscopo(ui.escopoAtual)} — ${vendedorFoco.nome} · ${meses[m]}/${a}`
      : `${tituloEscopo(ui.escopoAtual)} · ${meses[m]}/${a}`;
  }

  const elFalta = document.getElementById('painel-falta');
  if (elFalta) {
    elFalta.closest('.kpi-card').querySelector('.kpi-header').innerHTML = '<span>FALTA</span>';
    elFalta.innerHTML = fmtBRL(falta);
  }
  
  const elProj = document.getElementById('painel-projecao');
  if (elProj) {
    elProj.closest('.kpi-card').querySelector('.kpi-header').innerHTML = '<span>PROJEÇÃO</span>';
    elProj.innerHTML = fmtBRL(projecao);
  }
  
  const elDia = document.getElementById('painel-precisadia');
  if (elDia) {
    elDia.closest('.kpi-card').querySelector('.kpi-header').innerHTML = '<span>PRECISA / DIA</span>';
    elDia.closest('.kpi-card').querySelector('.kpi-hint').innerHTML = 'Para bater a meta no prazo';
    elDia.innerHTML = fmtBRL(porDia);
  }

  const numPct = document.getElementById('painel-pct');
  if (numPct) numPct.innerHTML = fmtBRL(faturado);

  const stEl = document.getElementById('painel-status');
  if (stEl) {
    stEl.innerHTML = (status === 'ACIMA' || status === 'SUPERVISOR')
      ? '<span class="badge ok">No Ritmo</span>' 
      : '<span class="badge danger">Abaixo</span>';
  }
  
  const barra = document.getElementById('painel-barra').firstElementChild;
  if (barra) {
    barra.style.width = Math.min(100, pctMeta) + '%';
    barra.className = pctMeta >= 100 ? 'ok' : (pctMeta >= 80 ? '' : 'danger');
  }

  const infoEl = document.getElementById('painel-dias-info');
  if (infoEl) infoEl.innerHTML = `Meta: <strong>${fmtBRL(meta)}</strong> · Faltam ${diasFaltam} dias úteis`;

  const faltaHint = document.getElementById('painel-falta-hint');
  if (faltaHint) faltaHint.innerHTML = falta > 0 ? `Faltam ${fmtPct(100 - pctMeta, 1)} para a meta` : 'Meta atingida! 🎉';

  const projHint = document.getElementById('painel-projecao-hint');
  if (projHint) {
    projHint.innerHTML = projecao >= meta
      ? '<span style="color:var(--af-verde)">Projeção acima da meta</span>'
      : '<span style="color:var(--af-vermelho)">Projeção abaixo da meta</span>';
  }

  renderGraficoMes(a, m, meta, isModoVendedor ? vendedorFoco.id : null);
  
  const cardEquipe = document.getElementById('painel-equipe-container')?.closest('.card-painel');
  if (cardEquipe) {
    if (isModoVendedor) cardEquipe.style.display = 'none';
    else {
      cardEquipe.style.display = 'block';
      renderTabelaEquipeMes(a, m, f);
    }
  }

  const tbodyEquipe = document.getElementById('painel-equipe-container');
  if (tbodyEquipe) {
    const thead = tbodyEquipe.closest('table').querySelector('thead');
    thead.innerHTML = `<tr><th>VENDEDOR</th><th class="num">FATURADO</th><th>% DA META</th><th class="num">PROJEÇÃO</th><th class="num">PRECISA/DIA</th><th class="num">TICKET</th><th>STATUS</th></tr>`;
  }

  renderSemana();
  renderAtencaoAgora(a, m, vendedorFoco, f);
}

function renderPainelPeriodo(dataIni, dataFim) {
  const isModoVendedor = !!ui.modoVendedor;
  let vendedorFoco = null;
  let f = null;

  if (isModoVendedor) vendedorFoco = state.vendedores.find(v => v.id === ui.modoVendedor);

  if (vendedorFoco) {
    const calc = calcVendedorPeriodo(vendedorFoco, dataIni, dataFim);
    f = { faturadoTotal: calc.faturado, pedidosTotal: calc.pedidos, ticketMedio: calc.ticket, dados: [calc] };
    let du = 0;
    let d = new Date(dataIni + 'T12:00:00'); const fEnd = new Date(dataFim + 'T12:00:00');
    while (d <= fEnd) { if (ehDiaUtil(d.getFullYear(), d.getMonth(), d.getDate())) du++; d.setDate(d.getDate() + 1); }
    f.diasUteisTotal = du;
  } else {
    f = calcPeriodo(dataIni, dataFim, ui.escopoAtual);
  }

  const tituloEl = document.getElementById('painel-titulo');
  if (tituloEl) {
    const dataIniFmt = dataIni.split('-').reverse().join('/');
    const dataFimFmt = dataFim.split('-').reverse().join('/');
    tituloEl.textContent = isModoVendedor
      ? `${empresaDoEscopo(ui.escopoAtual)} — ${vendedorFoco.nome} · ${dataIniFmt} a ${dataFimFmt}`
      : `${tituloEscopo(ui.escopoAtual)} · ${dataIniFmt} a ${dataFimFmt}`;
  }

  const faturado = f.faturadoTotal;
  const pedidos = f.pedidosTotal;
  const tk = f.ticketMedio;
  const du = f.diasUteisTotal;
  const mediaDia = du > 0 ? faturado / du : 0;

  const numPct = document.getElementById('painel-pct');
  if (numPct) numPct.innerHTML = fmtBRL(faturado);

  const stEl = document.getElementById('painel-status');
  if (stEl) stEl.innerHTML = '<span class="badge neutral">Período</span>';
  
  const barra = document.getElementById('painel-barra').firstElementChild;
  if (barra) barra.style.width = '0%';

  const infoEl = document.getElementById('painel-dias-info');
  if (infoEl) infoEl.innerHTML = `${pedidos} pedidos · ${du} dias úteis no período`;

  const ehAC = escopoEhAutoCenterPuro(ui.escopoAtual);
  const elFalta = document.getElementById('painel-falta');
  if (elFalta) {
    elFalta.closest('.kpi-card').querySelector('.kpi-header').innerHTML = `<span>${ehAC ? 'Nº DE OS' : 'PEDIDOS'}</span>`;
    elFalta.innerHTML = pedidos;
  }
  const faltaHint = document.getElementById('painel-falta-hint');
  if (faltaHint) faltaHint.innerHTML = ehAC ? 'Ordens de Serviço fechadas' : 'Pedidos realizados';

  const elProj = document.getElementById('painel-projecao');
  if (elProj) {
    elProj.closest('.kpi-card').querySelector('.kpi-header').innerHTML = '<span>TICKET MÉDIO</span>';
    elProj.innerHTML = fmtBRL(tk);
  }
  const projHint = document.getElementById('painel-projecao-hint');
  if (projHint) projHint.innerHTML = ehAC ? 'Valor médio por OS' : 'Valor médio por pedido';

  const elDia = document.getElementById('painel-precisadia');
  if (elDia) {
    elDia.closest('.kpi-card').querySelector('.kpi-header').innerHTML = '<span>MÉDIA / DIA ÚTIL</span>';
    elDia.closest('.kpi-card').querySelector('.kpi-hint').innerHTML = 'Faturamento por dia útil';
    elDia.innerHTML = fmtBRL(mediaDia);
  }

  renderGraficoPeriodo(dataIni, dataFim, isModoVendedor ? vendedorFoco.id : null);

  const cardEquipe = document.getElementById('painel-equipe-container')?.closest('.card-painel');
  if (cardEquipe) {
    if (isModoVendedor) cardEquipe.style.display = 'none';
    else {
      cardEquipe.style.display = 'block';
      renderTabelaEquipePeriodo(f.dados, faturado, du);
    }
  }
  
  const atencaoEl = document.getElementById('painel-acoes-container');
  if (atencaoEl) atencaoEl.innerHTML = '<div style="padding:32px; text-align:center; color:#888;">O radar de atenção é baseado no mês atual.</div>';
}

function renderGraficoMes(a, m, meta, vendedorId) {
  const ctx = document.getElementById('chart-meta-cockpit');
  if (!ctx || typeof Chart === 'undefined') return;
  if (chartMetaInstance) chartMetaInstance.destroy();

  const diasNoMes = new Date(a, m + 1, 0).getDate();
  const labels = [], dataRealizado = [], dataMetaIdeal = [];
  
  const du = calcDiasUteisNoMes(a, m);
  const metaDiaria = meta / Math.max(1, du);
  
  const hoje = new Date();
  const diaCorte = (hoje.getFullYear() === a && hoje.getMonth() === m) ? hoje.getDate() : diasNoMes;

  const valoresPorDia = {};
  const prefixo = a + '-' + String(m + 1).padStart(2, '0');
  state.lancamentos.forEach(l => {
  if (l.data.indexOf(prefixo) !== 0) return;
  if (vendedorId && l.vendedor !== vendedorId) return;
  if (!filialNoEscopo(l.filialId, ui.escopoAtual)) return;
  if (!ui.incluirAdministrativos && !vendedorId) {
    const v = state.vendedores.find(x => x.id === l.vendedor);
    if (v && v.papel === 'administrativo') return;
  }
  const dia = parseInt(l.data.slice(8, 10), 10);
  valoresPorDia[dia] = (valoresPorDia[dia] || 0) + (l.valor || 0);
});

  let acumulado = 0, metaAcumulada = 0;

  for (let d = 1; d <= diasNoMes; d++) {
    labels.push(d);
    if (new Date(a, m, d).getDay() % 6 !== 0) metaAcumulada += metaDiaria;
    dataMetaIdeal.push(metaAcumulada);

    if (d <= diaCorte) {
      acumulado += (valoresPorDia[d] || 0);
      dataRealizado.push(acumulado);
    } else {
      dataRealizado.push(null);
    }
  }

  const linhaHojePlugin = {
    id: 'linhaHoje',
    afterDraw(chart) {
      if (diaCorte >= diasNoMes) return;
      const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
      const xPos = x.getPixelForValue(diaCorte - 1);
      ctx.save(); ctx.beginPath(); ctx.moveTo(xPos, top); ctx.lineTo(xPos, bottom);
      ctx.lineWidth = 1; ctx.strokeStyle = '#888'; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.restore();
    }
  };

  chartMetaInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Realizado', data: dataRealizado, borderColor: '#0B0B0B', backgroundColor: 'rgba(11,11,11,0.05)', borderWidth: 2, pointRadius: 0, fill: true, tension: 0.1 },
        { label: 'Meta Ideal', data: dataMetaIdeal, borderColor: '#D60000', borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0, fill: false, tension: 0 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + fmtBRL(c.parsed.y) } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#888', font: { size: 10 } } },
        y: { beginAtZero: true, grid: { color: '#f0f0f0' }, ticks: { color: '#888', font: { size: 10 }, callback: v => 'R$ ' + (v/1000).toFixed(0) + 'k' } }
      }
    },
    plugins: [linhaHojePlugin]
  });
}

function renderGraficoPeriodo(dataIni, dataFim, vendedorId) {
  const ctx = document.getElementById('chart-meta-cockpit');
  if (!ctx || typeof Chart === 'undefined') return;
  if (chartMetaInstance) chartMetaInstance.destroy();

  const labels = [], dataRealizado = [];
  let acumulado = 0;
  
  let d = new Date(dataIni + 'T12:00:00');
  const f = new Date(dataFim + 'T12:00:00');
  
  const valoresPorDia = {};
 state.lancamentos.forEach(l => {
  if (l.data >= dataIni && l.data <= dataFim) {
      if (vendedorId && l.vendedor !== vendedorId) return;
      if (!filialNoEscopo(l.filialId, ui.escopoAtual)) return;
      if (!ui.incluirAdministrativos && !vendedorId) {
        const v = state.vendedores.find(x => x.id === l.vendedor);
        if (v && v.papel === 'administrativo') return;
      }
      valoresPorDia[l.data] = (valoresPorDia[l.data] || 0) + (l.valor || 0);
  }
});

  while (d <= f) {
    const iso = isoDate(d);
    labels.push(iso.slice(8, 10) + '/' + iso.slice(5, 7));
    acumulado += (valoresPorDia[iso] || 0);
    dataRealizado.push(acumulado);
    d.setDate(d.getDate() + 1);
  }

  chartMetaInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Realizado', data: dataRealizado, borderColor: '#0B0B0B', backgroundColor: 'rgba(11,11,11,0.05)', borderWidth: 2, pointRadius: 0, fill: true, tension: 0.1 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + fmtBRL(c.parsed.y) } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#888', font: { size: 10 } } },
        y: { beginAtZero: true, grid: { color: '#f0f0f0' }, ticks: { color: '#888', font: { size: 10 }, callback: v => 'R$ ' + (v/1000).toFixed(0) + 'k' } }
      }
    }
  });
}

export function renderSemana() {
  const ini = inicioSemana(ui.semanaRef);
  const fim = new Date(ini);
  fim.setDate(fim.getDate() + 5);

  const el = document.getElementById('sem-titulo');
  if (!el) return;

  el.textContent = String(ini.getDate()).padStart(2, '0') + '/' +
    String(ini.getMonth() + 1).padStart(2, '0') + ' a ' +
    String(fim.getDate()).padStart(2, '0') + '/' +
    String(fim.getMonth() + 1).padStart(2, '0');

  const ds = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

  let ativos = vendedoresNoEscopo(ui.escopoAtual).filter(v => v.ativo && (v.papel !== 'administrativo' || ui.incluirAdministrativos));
  if (ui.modoVendedor) ativos = ativos.filter(v => v.id === ui.modoVendedor);

  const lancamentosSemana = {};
  for (let i = 0; i < 6; i++) {
    const d = new Date(ini);
    d.setDate(d.getDate() + i);
    lancamentosSemana[isoDate(d)] = {};
  }
  
  state.lancamentos.forEach(l => {
    if (lancamentosSemana[l.data]) {
      lancamentosSemana[l.data][l.vendedor] = (lancamentosSemana[l.data][l.vendedor] || 0) + (l.valor || 0);
    }
  });

  const dados = ativos.map(v => {
    const pd = {};
    for (let i = 0; i < 6; i++) {
      const d = new Date(ini);
      d.setDate(d.getDate() + i);
      const iso = isoDate(d);
      pd[i] = lancamentosSemana[iso][v.id] || 0;
    }
    let t = 0;
    for (let j = 0; j < 6; j++) t += pd[j];
    return { v, porDia: pd, total: t };
  });

  const td = [0, 0, 0, 0, 0, 0];
  dados.forEach(d => { for (let i = 0; i < 6; i++) td[i] += d.porDia[i]; });
  const tg = td.reduce((a, b) => a + b, 0);

  const duMes = calcDiasUteisNoMes(ini.getFullYear(), ini.getMonth());
  const metaSem = ativos
    .filter(v => !v.supervisor)
    .reduce((s, v) => s + (getMetaVendedor(v, ini.getFullYear(), ini.getMonth()).meta || 0), 0) * (5 / Math.max(1, duMes));
  
  const pct = metaSem > 0 ? (tg / metaSem) * 100 : 0;

  const fatEl = document.getElementById('semana-fat');
  if (fatEl) fatEl.innerHTML = fmtBRL(tg);
  const metaLabel = document.getElementById('semana-meta-label');
  if (metaLabel) metaLabel.innerHTML = `Meta: ${fmtBRL(metaSem)}`;
  const pctEl = document.getElementById('semana-pct');
  if (pctEl) pctEl.innerHTML = `${pct.toFixed(0)}% da meta semanal`;
  
  const barra = document.getElementById('semana-barra');
  if (barra) {
    barra.style.width = Math.min(100, pct) + '%';
    barra.className = 'tabela-barra-fill ' + (pct >= 100 ? 'verde' : (pct >= 80 ? '' : 'vermelho'));
  }

  let h = '<tr><th>Vendedor</th>';
  for (let i = 0; i < 6; i++) h += '<th class="num">' + ds[i] + '</th>';
  h += '<th class="num">Total</th></tr>';

  let b = '';
  dados.forEach(row => {
    b += '<tr><td data-label="Vendedor"><strong>' + escapeHtml(row.v.nome) + '</strong></td>';
    for (let i = 0; i < 6; i++) {
      b += '<td class="num" data-label="' + ds[i] + '">' + (row.porDia[i] > 0 ? fmtBRL(row.porDia[i]) : '—') + '</td>';
    }
    b += '<td class="num" data-label="Total"><strong>' + fmtBRL(row.total) + '</strong></td></tr>';
  });
  
  b += '<tr><td class="bg-preto" data-label="Vendedor" style="color:#fff; font-weight:700;">TOTAL</td>';
  for (let j = 0; j < 6; j++) {
    b += '<td class="num bg-preto" data-label="' + ds[j] + '" style="color:#fff; font-weight:700;">' + (td[j] > 0 ? fmtBRL(td[j]) : '—') + '</td>';
  }
  b += '<td class="num bg-preto" data-label="Total" style="color:#fff; font-weight:700;">' + fmtBRL(tg) + '</td></tr>';

  const semDesktop = document.getElementById('sem-desktop');
  if (semDesktop) semDesktop.innerHTML = `<table class="tabela-cockpit">${h}${b}</table>`;

  const tabs = document.getElementById('sem-tabs');
  if (tabs) {
    tabs.querySelectorAll('button').forEach(btn => {
      if (parseInt(btn.dataset.dia, 10) === ui.diaSemanaMobile) btn.classList.add('active');
      else btn.classList.remove('active');
    });
  }

  const idx = ui.diaSemanaMobile - 1;
  const dd2 = new Date(ini);
  dd2.setDate(dd2.getDate() + idx);

  let hh = '<div style="margin-bottom:8px;font-weight:600;">' + ds[idx] + ' — ' + String(dd2.getDate()).padStart(2, '0') + '/' + String(dd2.getMonth() + 1).padStart(2, '0') + '</div>';
  dados.forEach(row => {
    const x = row.porDia[idx];
    hh += '<div class="ficha-lista-item"><div class="nome">' + escapeHtml(row.v.nome) + '</div><div class="valor">' + (x > 0 ? fmtBRL(x) : '—') + '</div></div>';
  });
  
  const semMobile = document.getElementById('sem-mobile');
  if (semMobile) semMobile.innerHTML = hh;
}

function renderTabelaEquipeMes(a, m, f) {
  const tbody = document.getElementById('painel-equipe-container');
  if (!tbody) return;

 let vendedores = f.dados ? f.dados.filter(d => {
  if (d.vendedor.papel === 'vendedor') return true;
  if (ui.incluirAdministrativos && d.vendedor.papel === 'administrativo') return true;
  return false;
}) : [];
  vendedores.sort((x, y) => (y.pctMeta || 0) - (x.pctMeta || 0));

  if(vendedores.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:20px; color:#888;">Nenhum vendedor com dados.</td></tr>';
    return;
  }

  tbody.innerHTML = vendedores.map(d => {
    const v = d.vendedor;
    const pct = d.pctMeta || 0;
    const gap = d.meta > 0 ? d.meta * (calcDiasUteisDecorridos(a, m) / calcDiasUteisNoMes(a, m)) : 0;
    const isAbaixo = d.faturado < gap;

    let statusBadge = '<span class="badge ok">No ritmo</span>';
    if (pct === 0) statusBadge = '<span class="badge neutral">Sem dados</span>';
    else if (isAbaixo) statusBadge = '<span class="badge danger">Abaixo</span>';

    const barraCls = isAbaixo ? 'vermelho' : 'verde';
    const marcadorPct = d.meta > 0 ? Math.min(100, (gap / d.meta) * 100) : 0;

    return `
      <tr>
        <td data-label="Vendedor"><strong>${escapeHtml(v.nome)}</strong></td>
        <td class="num" data-label="Faturado">${fmtBRL(d.faturado)}</td>
        <td data-label="% Meta" style="width: 180px;">
          <div class="tabela-barra-wrap">
            <div class="tabela-barra-bg">
              <div class="tabela-barra-fill ${barraCls}" style="width: ${Math.min(100, pct)}%"></div>
              <div class="tabela-barra-marker" style="left: ${marcadorPct}%"></div>
            </div>
            <span style="font-size:11px; font-weight:600; width:35px;">${pct.toFixed(0)}%</span>
          </div>
        </td>
        <td class="num" data-label="Projeção">${fmtBRL(d.projecao)}</td>
        <td class="num ${isAbaixo ? 'vermelho' : ''}" data-label="Precisa/Dia">${fmtBRL(d.metaDia)}</td>
        <td class="num" data-label="Ticket">${fmtBRL(d.ticket)}</td>
        <td data-label="Status">${statusBadge}</td>
      </tr>
    `;
  }).join('');
}

function renderTabelaEquipePeriodo(dados, totalFat, du) {
  const tbody = document.getElementById('painel-equipe-container');
  if (!tbody) return;

  let vendedores = dados.filter(d => {
  if (d.vendedor.papel === 'vendedor' || d.vendedor.papel === 'diretor') return true;
  if (ui.incluirAdministrativos && d.vendedor.papel === 'administrativo') return true;
  return false;
});
  vendedores.sort((x, y) => y.faturado - x.faturado);

  if(vendedores.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:20px; color:#888;">Nenhum vendedor com dados no período.</td></tr>';
    return;
  }

  const thead = tbody.closest('table').querySelector('thead');
  thead.innerHTML = `<tr>
    <th>VENDEDOR</th>
    <th class="num">FATURADO</th>
    <th class="num">% PART.</th>
    <th class="num">PEDIDOS</th>
    <th class="num">TICKET MÉDIO</th>
    <th class="num">MÉDIA / DIA</th>
    <th>STATUS</th>
  </tr>`;

  tbody.innerHTML = vendedores.map(d => {
    const pctPart = totalFat > 0 ? (d.faturado / totalFat) * 100 : 0;
    const mediaDia = du > 0 ? d.faturado / du : 0;
    
    return `
      <tr>
        <td data-label="Vendedor"><strong>${escapeHtml(d.vendedor.nome)}</strong></td>
        <td class="num" data-label="Faturado">${fmtBRL(d.faturado)}</td>
        <td class="num" data-label="% Part.">${pctPart.toFixed(1)}%</td>
        <td class="num" data-label="Pedidos">${d.pedidos}</td>
        <td class="num" data-label="Ticket">${fmtBRL(d.ticket)}</td>
        <td class="num" data-label="Média/Dia">${fmtBRL(mediaDia)}</td>
        <td>—</td>
      </tr>
    `;
  }).join('');
}

function renderAtencaoAgora(a, m, vendedorFoco, fCalculada) {
  const el = document.getElementById('painel-acoes-container');
  if (!el) return;

  // Skeleton temporário
  el.innerHTML = '<div class="skeleton skeleton-box" style="height: 70px; margin-bottom: 8px;"></div><div class="skeleton skeleton-box" style="height: 70px;"></div>';

  setTimeout(() => {
    let alertas = [];

    if (vendedorFoco) {
      const d = calcVendedor(vendedorFoco, a, m);
      const gap = d.meta * (calcDiasUteisDecorridos(a, m) / calcDiasUteisNoMes(a, m));
      if (d.faturado < gap && d.faturado > 0) {
        alertas.push({ tipo: 'vendedor', titulo: 'Atenção ao seu ritmo', desc: `${fmtBRL(gap - d.faturado)} atrás do esperado. Precisa de ${fmtBRL(d.metaDia)}/dia.`, peso: 999999 });
      }
      let clientesRisco = state.clientes.filter(c => c.vendedor === vendedorFoco.id && (c.diasSemComprar || 0) > 30 && c.valorMedioMensal > 1000).sort((a, b) => b.valorMedioMensal - a.valorMedioMensal).slice(0, 4);
      clientesRisco.forEach(c => { alertas.push({ tipo: 'cliente', titulo: c.nome, desc: `${c.diasSemComprar} dias sem comprar. Valor: ${fmtBRL(c.valorMedioMensal)}/mês.`, peso: c.valorMedioMensal, clienteObj: c }); });
    } else {
      const dadosVendedores = fCalculada.dados || [];
     dadosVendedores.filter(d => d.vendedor.papel === 'vendedor' || (ui.incluirAdministrativos && d.vendedor.papel === 'administrativo')).forEach(d => {
        const gap = d.meta * (calcDiasUteisDecorridos(a, m) / calcDiasUteisNoMes(a, m));
        if (d.faturado < gap && d.faturado > 0) {
          alertas.push({ tipo: 'vendedor', titulo: d.vendedor.nome + ' está abaixo do ritmo', desc: `${fmtBRL(gap - d.faturado)} atrás. Precisa de ${fmtBRL(d.metaDia)}/dia.`, peso: gap - d.faturado, vendedorId: d.vendedor.id });
        }
      });
      let clientesRisco = state.clientes.filter(c => filialNoEscopo(c.filialId, ui.escopoAtual) && (c.diasSemComprar || 0) > 30 && c.valorMedioMensal > 5000).sort((a, b) => b.valorMedioMensal - a.valorMedioMensal).slice(0, 2);
      clientesRisco.forEach(c => { alertas.push({ tipo: 'cliente', titulo: c.nome, desc: `${c.diasSemComprar} dias sem comprar. Valor: ${fmtBRL(c.valorMedioMensal)}/mês.`, peso: c.valorMedioMensal * 1.5, clienteObj: c }); });
      alertas.sort((x, y) => y.peso - x.peso); alertas = alertas.slice(0, 5);
    }

    if (alertas.length === 0) { el.innerHTML = '<div style="padding:32px; text-align:center; color:#888;">Tudo tranquilo no radar.</div>'; return; }

    el.innerHTML = alertas.map(al => {
      let botoes = '';
      if (al.tipo === 'vendedor' && al.vendedorId) {
        botoes = `<button class="btn btn-sm" onclick="event.stopPropagation(); window._abrirFichaVendedor('${al.vendedorId}')">Ver Ficha</button>`;
      } else if (al.tipo === 'cliente' && al.clienteObj) {
        const tel = obterTelefoneCliente(al.clienteObj.nome);
        
        let nomeVendedorZap = '';
        if (session.vendedor && session.vendedor.papel !== 'diretor') {
           nomeVendedorZap = session.vendedor.nome;
        } else if (ui.modoVendedor) {
           const vModo = state.vendedores.find(x => x.id === ui.modoVendedor);
           if (vModo) nomeVendedorZap = vModo.nome;
        } else {
           const vendedorResp = state.vendedores.find(x => x.id === al.clienteObj.vendedor);
           if (vendedorResp) nomeVendedorZap = vendedorResp.nome;
        }
        
        if (tel) {
          botoes += `<button class="btn btn-sm" style="background:#25D366;color:#fff;border-color:#25D366;" onclick="event.stopPropagation(); window._abrirWhatsApp('${tel}', '${escapeHtml(al.clienteObj.nome)}', '${escapeHtml(nomeVendedorZap)}')">💬 Zap</button>`;
        }
        botoes += `<button class="btn btn-sm btn-primary" onclick="event.stopPropagation(); window._abrirModalLigacao(null, { empresa: '${escapeHtml(al.clienteObj.nome)}', cidade: '${escapeHtml(al.clienteObj.cidade)}', estado: '${escapeHtml(al.clienteObj.uf)}', vendedor: '${al.clienteObj.vendedor}' })">📞 Ligar</button>`;
      }

      return `
      <div class="acao-item" style="align-items:center;">
        <div class="acao-icon" style="background: ${al.tipo === 'vendedor' ? 'var(--af-amarelo)' : 'var(--af-vermelho)'}"></div>
        <div class="acao-content">
          <div class="acao-title">${escapeHtml(al.titulo)}</div>
          <div class="acao-desc">${escapeHtml(al.desc)}</div>
        </div>
        <div style="display:flex; gap:8px;">${botoes}</div>
      </div>
    `}).join('');
  }, 300); // 300ms para simular carregamento
}

function obterTelefoneCliente(nomeCliente) {
  const norm = normalizarNomeCliente(nomeCliente);
  const cli = state.clientes.find(c => normalizarNomeCliente(c.nome) === norm);
  if (cli && cli.telefone) return cli.telefone;
  const ligs = state.ligacoes.filter(l => normalizarNomeCliente(l.empresa) === norm && l.telefone);
  if (ligs.length > 0) {
    ligs.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    return ligs[0].telefone;
  }
  return null;
}

export function gerarRelatorioMatinal() {
  const ref = mesRefAtual(ui.escopoAtual);
  const a = ref.ano, m = ref.mes;
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const isModoVendedor = !!ui.modoVendedor;
  let vendedorFoco = null;
  let f = null;

  if (isModoVendedor) vendedorFoco = state.vendedores.find(v => v.id === ui.modoVendedor);

  if (vendedorFoco) f = calcVendedor(vendedorFoco, a, m);
  else f = calcFilial(a, m, ui.escopoAtual);

  const faturado = isModoVendedor ? f.faturado : f.faturadoTotal;
  const meta = isModoVendedor ? f.meta : f.metaTotal;
  const falta = isModoVendedor ? Math.max(0, meta - faturado) : f.falta;
  const projecao = f.projecao;
  const pctMeta = meta > 0 ? (faturado / meta) * 100 : 0;

  let txt = `*Alta Fix — Relatório Matinal*\n`;
  txt += `_Data: ${new Date().toLocaleDateString('pt-BR')}_\n`;
  txt += `_Mês: ${meses[m]}/${a}_\n\n`;
  
  txt += `📊 *Visão Geral (${isModoVendedor ? vendedorFoco.nome : escopoNome(ui.escopoAtual)})*\n`;
  txt += `Faturado: ${fmtBRL(faturado)}\n`;
  txt += `Meta: ${fmtBRL(meta)} (${pctMeta.toFixed(0)}%)\n`;
  txt += `Projeção: ${fmtBRL(projecao)}\n`;
  if (falta > 0) txt += `Falta: ${fmtBRL(falta)}\n\n`;
  else txt += `Meta atingida! 🎉\n\n`;

  txt += `🎯 *Prioridades do Dia*\n`;
  
  let count = 0;
  if (isModoVendedor) {
    const d = calcVendedor(vendedorFoco, a, m);
    const gap = d.meta * (calcDiasUteisDecorridos(a, m) / calcDiasUteisNoMes(a, m));
    if (d.faturado < gap) {
      txt += `• Atrasar o ritmo: precisa de ${fmtBRL(d.metaDia)}/dia.\n`;
      count++;
    }
    let clientesRisco = state.clientes.filter(c => c.vendedor === vendedorFoco.id && (c.diasSemComprar || 0) > 30 && c.valorMedioMensal > 1000).sort((a, b) => b.valorMedioMensal - a.valorMedioMensal).slice(0, 3);
    clientesRisco.forEach(c => { txt += `• Ligar para ${c.nome} (${c.diasSemComprar} dias sem comprar, potencial de ${fmtBRL(c.valorMedioMensal)}).\n`; count++; });
  } else {
    const dadosVendedores = f.dados || [];
    dadosVendedores.filter(d => d.vendedor.papel === 'vendedor').forEach(d => {
      const gap = d.meta * (calcDiasUteisDecorridos(a, m) / calcDiasUteisNoMes(a, m));
      if (d.faturado < gap && count < 3) {
        txt += `• Cobrar ${d.vendedor.nome}: ${fmtBRL(gap - d.faturado)} atrás do ritmo.\n`;
        count++;
      }
    });
    let clientesRisco = state.clientes.filter(c => filialNoEscopo(c.filialId, ui.escopoAtual) && (c.diasSemComprar || 0) > 30 && c.valorMedioMensal > 5000).sort((a, b) => b.valorMedioMensal - a.valorMedioMensal).slice(0, 2);
    clientesRisco.forEach(c => { txt += `• Alerta: ${c.nome} (${c.diasSemComprar} dias, ${fmtBRL(c.valorMedioMensal)}/mês).\n`; count++; });
  }

  if (count === 0) txt += `• Nenhuma pendência crítica no momento.\n`;

  txt += `\n_Gerado pelo Alta Fix_`;

  copiarTexto(txt);
}

// ============================================================
// IMPRESSÃO (CORRIGIDA)
// ============================================================
export function imprimirHTML(titulo, subtitulo, conteudoHTML) {
  const janela = window.open('', '_blank');
  if (!janela) {
    uiAlert('Por favor, permita pop-ups no navegador para imprimir.');
    return;
  }
  janela.document.write(`
    <html>
    <head>
      <title>${titulo}</title>
      <style>
        body { font-family: 'Inter', sans-serif; padding: 20px; color: #333; }
        h1 { font-size: 24px; margin-bottom: 4px; }
        h2 { font-size: 14px; color: #666; font-weight: normal; margin-bottom: 20px; border-bottom: 1px solid #ccc; padding-bottom: 10px; }
        h3 { font-size: 16px; margin-top: 20px; margin-bottom: 10px; border-bottom: 1px solid #eee; padding-bottom: 4px;}
        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }
        th { background: #f8fafc; padding: 8px; text-align: left; border-bottom: 2px solid #cbd5e1; }
        td { padding: 8px; border-bottom: 1px solid #e2e8f0; }
        .num { text-align: right; }
        .footer { margin-top: 40px; text-align: center; font-size: 10px; color: #888; }
        
        /* Estilo do botão de fechar */
        .btn-fechar { 
          position: fixed; top: 20px; right: 20px; 
          padding: 8px 16px; background: #0B0B0B; color: #fff; 
          border: none; border-radius: 4px; cursor: pointer; 
          font-family: sans-serif; font-size: 14px;
          box-shadow: 0 2px 5px rgba(0,0,0,0.2);
        }
        .btn-fechar:hover { background: #333; }
        
        @media print {
          body { padding: 0; }
          @page { margin: 2cm; }
          .btn-fechar { display: none; /* Esconde o botão na impressão */ }
        }
      </style>
    </head>
    <body>
      <!-- Botão de fechar visível apenas na tela -->
      <button class="btn-fechar" onclick="window.close()">✕ Fechar Aba</button>
      
      <h1>${titulo}</h1>
      <h2>${subtitulo}</h2>
      ${conteudoHTML}
      <div class="footer">Gerado pelo Alta Fix · Desenvolvido por <strong>Eric Paiva</strong> · ${new Date().toLocaleString('pt-BR')}</div>
      
      <script>
        window.onload = function() { 
          window.print(); 
          // O window.close() foi removido daqui
        }
      </script>
    </body>
    </html>
  `);
  janela.document.close();
}