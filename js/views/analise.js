// ============================================================
// views/analise.js — YoY + MoM + Geo + Heatmap (Auditoria Etapa 2)
// ============================================================

import { state, ui } from '../state.js';
import { fmtBRL, fmtNum, fmtPct, escapeHtml, normalizarNomeCliente, toast, isoDate, diffDias } from '../utils.js';
import { comparativoNoEscopo, filialNoEscopo } from '../calc.js';
import { calcularDiagnosticoMoM, listarMesesComDados } from '../calc_diagnostico.js';
import { imprimirHTML } from './painel.js';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
               'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const CIDADE_FALLBACK = 'MARABÁ';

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

// ------------------------------------------------------------
// Helpers de escopo / cidades
// ------------------------------------------------------------
function vendedoresNoEscopoAnalise() {
  return (state.vendedores || []).filter(v => {
    const papelOk = (v.papel === 'vendedor' || v.papel === 'diretor') ||
                    (ui.incluirAdministrativos && v.papel === 'administrativo');
    if (!papelOk) return false;
    return filialNoEscopo(v.filialId, ui.escopoAtual) &&
           (!ui.modoVendedor || v.id === ui.modoVendedor);
  });
}

function cidadesNoEscopoAnalise() {
  const set = new Set();
  (state.clientes || []).forEach(c => {
    if (!filialNoEscopo(c.filialId, ui.escopoAtual)) return;
    if (ui.modoVendedor && c.vendedor !== ui.modoVendedor) return;
    if (c.cidade && c.cidade !== '_' && normalizarNomeCliente(c.cidade) !== 'SEM CIDADE') set.add(c.cidade.trim());
  });
  (state.clientesImportacoes || []).forEach(r => {
    if (!filialNoEscopo(r.filialId, ui.escopoAtual)) return;
    if (ui.modoVendedor && r.vendedor !== ui.modoVendedor) return;
    if (r.cidade && r.cidade !== '_' && normalizarNomeCliente(r.cidade) !== 'SEM CIDADE') set.add(r.cidade.trim());
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function resolveCidadeKey(cidade) {
  const raw = String(cidade || '').trim();
  if (!raw || normalizarNomeCliente(raw) === 'SEM CIDADE') {
    return { key: normalizarNomeCliente(CIDADE_FALLBACK), display: CIDADE_FALLBACK };
  }
  return { key: normalizarNomeCliente(raw), display: raw };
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

  if (selVend) {
    const assinatura = 'esc=' + ui.escopoAtual + '|modo=' + (ui.modoVendedor || '');
    if (selVend.dataset.assinatura !== assinatura) {
      let opts = '<option value="">Todo o time</option>';
      vendedoresNoEscopoAnalise().forEach(v => {
        opts += `<option value="${escapeHtml(v.nome.toUpperCase())}">${escapeHtml(v.nome)}</option>`;
      });
      selVend.innerHTML = opts;
      selVend.dataset.assinatura = assinatura;
      if (ui.modoVendedor) {
        const v = state.vendedores.find(x => x.id === ui.modoVendedor);
        if (v) selVend.value = v.nome.toUpperCase();
      }
    }
  }

  const compOriginal = comparativoNoEscopo(ui.escopoAtual);
  const periodo = selPeriodo?.value || 'ytd';
  const mesAtual = new Date().getMonth();
  const limiteMes = periodo === 'ytd' ? mesAtual : 11;
  const vendFiltro = (selVend?.value || (ui.modoVendedor ? (state.vendedores.find(v => v.id === ui.modoVendedor)?.nome || '').toUpperCase() : '')).toUpperCase();
  const anoAtual = new Date().getFullYear();

  const adminIds = ui.incluirAdministrativos
    ? new Set()
    : new Set((state.vendedores || []).filter(v => v.papel === 'administrativo').map(v => v.id));

  const dadosPorMes = MESES.map((nomeMes, idx) => {
    let f25 = 0, f26 = 0, p25 = 0, p26 = 0;

    const mComp = compOriginal.find(c => c.mes.toLowerCase().startsWith(nomeMes.slice(0, 3).toLowerCase()));
    if (mComp) {
      if (!vendFiltro) {
        f25 = mComp.fat2025 || 0; p25 = mComp.ped2025 || 0;
      } else if (mComp.vendedores && mComp.vendedores[vendFiltro]) {
        f25 = mComp.vendedores[vendFiltro].fat2025 || 0;
        p25 = mComp.vendedores[vendFiltro].ped2025 || 0;
      }
    }

    const prefixo26 = anoAtual + '-' + String(idx + 1).padStart(2, '0');
    state.lancamentos.forEach(l => {
      if (!ui.incluirAdministrativos && adminIds.has(l.vendedor)) return;
      if (l.data.indexOf(prefixo26) === 0 && filialNoEscopo(l.filialId, ui.escopoAtual)) {
        const matchVend = !vendFiltro || l.vendedor === state.vendedores.find(v => v.nome.toUpperCase() === vendFiltro)?.id;
        if (matchVend) {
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
  const semBaseFat = t25 === 0 && t26 > 0;
  const crescPct = t25 > 0 ? (crescRS / t25) * 100 : 0;
  const tk25 = ped25 > 0 ? t25 / ped25 : 0;
  const tk26 = ped26 > 0 ? t26 / ped26 : 0;
  const tkPct = tk25 > 0 ? ((tk26 - tk25) / tk25) * 100 : 0;

  let badgeFat = '';
  if (semBaseFat) {
    badgeFat = '<span class="badge" style="margin-left:8px; background:#E0E7FF; color:#3730A3;">SEM BASE 2025</span>';
  } else if (t25 > 0 || t26 > 0) {
    badgeFat = `<span class="badge ${crescRS >= 0 ? 'ok' : 'danger'}" style="margin-left:8px;">${crescPct > 0 ? '▲' : '▼'} ${fmtPct(Math.abs(crescPct), 1)}</span>`;
  }

  let badgeTk = '';
  if (tk25 === 0 && tk26 > 0) {
    badgeTk = '<span class="badge" style="margin-left:8px; background:#E0E7FF; color:#3730A3;">SEM BASE 2025</span>';
  } else if (tk25 > 0) {
    badgeTk = `<span class="badge ${tkPct >= 0 ? 'ok' : 'danger'}" style="margin-left:8px;">${tkPct > 0 ? '▲' : '▼'} ${fmtPct(Math.abs(tkPct), 1)}</span>`;
  }

  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-header">FATURAMENTO (${periodo === 'ytd' ? 'YTD' : 'ANO'})</div>
        <div class="kpi-value">${fmtBRL(t26)}</div>
        <div class="kpi-hint">2025: ${fmtBRL(t25)} ${badgeFat}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-header">PEDIDOS</div>
        <div class="kpi-value">${fmtNum(ped26, 0)}</div>
        <div class="kpi-hint">2025: ${fmtNum(ped25, 0)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-header">TICKET MÉDIO</div>
        <div class="kpi-value">${fmtBRL(tk26)}</div>
        <div class="kpi-hint">2025: ${fmtBRL(tk25)} ${badgeTk}</div>
      </div>
    `;
  }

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
        y: { beginAtZero: true, grid: { color: '#f0f0f0' }, ticks: { callback: v => 'R$ ' + (v / 1000).toFixed(0) + 'k' } },
        x: { grid: { display: false } }
      }
    }
  });
}

function renderRankingComLeitura(dadosPorMes) {
  const tbody = document.getElementById('tbody-ranking-leitura');
  if (!tbody) return;

  const vendedoresMap = {};
  (state.vendedores || []).forEach(v => {
    if (v.papel === 'administrativo' && !ui.incluirAdministrativos) return;
    if (!filialNoEscopo(v.filialId, ui.escopoAtual)) return;
    if (ui.modoVendedor && v.id !== ui.modoVendedor) return;
    if (v.papel !== 'vendedor' && v.papel !== 'diretor' && v.papel !== 'administrativo') return;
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
      variacaoHtml = '<span class="badge" style="background:#E0E7FF; color:#3730A3;">SEM BASE 2025</span>';
      leituraHtml = 'Sem histórico de 2025.';
    } else if (v.f25 > 0 && v.f26 === 0) {
      variacaoHtml = '<span class="badge danger">-100%</span>';
      leituraHtml = 'Sem vendas em 2026.';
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
        <td data-label="Vendedor"><strong>${i + 1}º ${escapeHtml(v.nome)}</strong></td>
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
// 2. SUBTAB MoM
// ============================================================
function renderAnaliseMoM() {
  const selVend = document.getElementById('mom-vendedor');
  const selMes = document.getElementById('mom-mes');
  const selCidade = document.getElementById('mom-cidade');
  if (!selVend || !selMes || !selCidade) return;

  const assinatura = 'esc=' + ui.escopoAtual + '|modo=' + (ui.modoVendedor || '');
  if (selVend.options.length <= 1 || selVend.dataset.assinatura !== assinatura) {
    let opts = '<option value="all">Todo o time</option>';
    vendedoresNoEscopoAnalise().forEach(v => {
      opts += `<option value="${v.id}">${escapeHtml(v.nome)}</option>`;
    });
    selVend.innerHTML = opts;
    selVend.dataset.assinatura = assinatura;
    if (ui.modoVendedor) selVend.value = ui.modoVendedor;
  }

  const assinaturaCid = 'esc=' + ui.escopoAtual + '|modo=' + (ui.modoVendedor || '');
  if (selCidade.options.length <= 1 || selCidade.dataset.assinatura !== assinaturaCid) {
    let opts = '<option value="">Todas as cidades</option>';
    cidadesNoEscopoAnalise().forEach(cid => {
      opts += `<option value="${escapeHtml(cid)}">${escapeHtml(cid)}</option>`;
    });
    selCidade.innerHTML = opts;
    selCidade.dataset.assinatura = assinaturaCid;
  }

  if (selVend.dataset.bind !== '1') {
    selVend.onchange = () => { popularMesesMoM(selVend.value); renderPainelMoM(selVend.value, selMes.value, selCidade.value); };
    selCidade.onchange = () => { renderPainelMoM(selVend.value, selMes.value, selCidade.value); };
    selMes.onchange = () => renderPainelMoM(selVend.value, selMes.value, selCidade.value);
    selVend.dataset.bind = '1';
  }

  if (selMes.options.length === 0) popularMesesMoM(selVend.value);
  renderPainelMoM(selVend.value, selMes.value, selCidade.value);
}

function popularMesesMoM(vendedorId) {
  const selMes = document.getElementById('mom-mes');
  if (!selMes) return;
  const vendParam = (ui.modoVendedor || (vendedorId && vendedorId !== 'all' ? vendedorId : null));
  const meses = listarMesesComDados(vendParam);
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

  if (mesAtualSel && meses.includes(mesAtualSel)) selMes.value = mesAtualSel;
  else selMes.value = meses.indexOf(chaveHoje) >= 0 ? chaveHoje : meses[0];
}

function removerGradeEstaticaMoM() {
  document.querySelectorAll('#mom-perdas, #mom-novos').forEach(el => {
    if (el.closest('#mom-grid-listas')) return;
    const card = el.closest('.card-painel');
    const wrap = card ? card.parentElement : null;
    if (wrap && !wrap.id) wrap.remove();
    else if (card) card.remove();
  });
}

// ------------------------------------------------------------
// Cache + render assíncrono do MoM (Frente B + C)
// ------------------------------------------------------------
const momCache = new Map();
const MOM_CACHE_MAX = 30;
let renderTokenMoM = 0;

function momCacheKey(vendedorId, mesRef, cidadeFiltro) {
  return `${vendedorId || 'all'}|${mesRef || ''}|${cidadeFiltro || ''}|${ui.escopoAtual || 'ALL'}|${ui.modoVendedor || ''}|adm=${ui.incluirAdministrativos ? '1' : '0'}`;
}

function invalidateMomCacheIfStateChanged() {
  const sig = state._momCacheSig;
  const curr = [
    state.clientes, state.clientesImportacoes, state.lancamentos,
    state.metas, state.vendedores
  ];
  if (!sig) { state._momCacheSig = curr; return; }
  for (let i = 0; i < curr.length; i++) {
    if (sig[i] !== curr[i]) {
      momCache.clear();
      state._momCacheSig = curr;
      return;
    }
  }
}

function momCacheSet(key, value) {
  if (momCache.size >= MOM_CACHE_MAX) {
    const firstKey = momCache.keys().next().value;
    momCache.delete(firstKey);
  }
  momCache.set(key, value);
}

function renderSkeletonKpis() {
  const card = `
    <div class="kpi-card">
      <div class="skeleton skeleton-text" style="width:60%; height:11px; margin-bottom:16px;"></div>
      <div class="skeleton" style="height:38px; width:80%; margin-bottom:12px; border-radius:4px;"></div>
      <div class="skeleton skeleton-text" style="width:70%;"></div>
    </div>`;
  return card + card + card + card;
}

function renderSkeletonImpacto() {
  const bloco = `
    <div>
      <div class="skeleton skeleton-text" style="width:50%; height:14px; margin-bottom:16px;"></div>
      <div class="skeleton skeleton-box" style="height:80px; margin-bottom:12px; border-radius:6px;"></div>
      <div class="skeleton skeleton-box" style="height:80px; border-radius:6px;"></div>
    </div>`;
  return `
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 20px;">
      ${bloco}
      ${bloco}
    </div>
    <div class="skeleton skeleton-box" style="height:200px; margin-top:24px; border-radius:6px;"></div>
  `;
}

function renderPainelMoM(vendedorId, mesRef, cidadeFiltro) {
  const kpiEl = document.getElementById('mom-kpis');
  const impactoEl = document.getElementById('mom-impacto-resumo');
  if (!kpiEl || !impactoEl) return;

  if (chartImpactoInstance) { chartImpactoInstance.destroy(); chartImpactoInstance = null; }
  if (ui.modoVendedor) vendedorId = ui.modoVendedor;

  const token = ++renderTokenMoM;

  kpiEl.innerHTML = renderSkeletonKpis();
  impactoEl.innerHTML = renderSkeletonImpacto();

  invalidateMomCacheIfStateChanged();

  if (!mesRef) {
    requestAnimationFrame(() => {
      if (renderTokenMoM !== token) return;
      kpiEl.innerHTML = '<div class="kpi-card" style="grid-column:1/-1; text-align:center; color:#888; padding:24px;">Sem dados para este filtro.</div>';
      impactoEl.innerHTML = '';
      const perdasEl = document.getElementById('mom-perdas');
      const novosEl = document.getElementById('mom-novos');
      if (perdasEl) perdasEl.innerHTML = '';
      if (novosEl) novosEl.innerHTML = '';
    });
    return;
  }

  const key = momCacheKey(vendedorId, mesRef, cidadeFiltro);

  if (momCache.has(key)) {
    const cached = momCache.get(key);
    requestAnimationFrame(() => {
      if (renderTokenMoM !== token) return;
      applyPainelMoM(cached.d, cached.ctx);
    });
    return;
  }

  requestAnimationFrame(() => {
    if (renderTokenMoM !== token) return;
    let d;
    try {
      d = calcularDiagnosticoMoM(vendedorId, mesRef, cidadeFiltro);
    } catch (err) {
      console.error('[MoM] erro no cálculo:', err);
      kpiEl.innerHTML = '<div class="kpi-card" style="grid-column:1/-1; text-align:center; color:var(--af-vermelho); padding:24px;">Erro ao calcular o MoM.</div>';
      impactoEl.innerHTML = '';
      return;
    }
    if (!d) {
      kpiEl.innerHTML = '<div class="kpi-card" style="grid-column:1/-1; text-align:center; color:#888; padding:24px;">Sem dados para este filtro.</div>';
      impactoEl.innerHTML = '';
      return;
    }
    momCacheSet(key, { d, ctx: { vendedorId, mesRef, cidadeFiltro } });
    if (renderTokenMoM !== token) return;
    applyPainelMoM(d, { vendedorId, mesRef, cidadeFiltro });
  });
}

function applyPainelMoM(d, ctx) {
  const kpiEl = document.getElementById('mom-kpis');
  const impactoEl = document.getElementById('mom-impacto-resumo');
  const perdasEl = document.getElementById('mom-perdas');
  const novosEl = document.getElementById('mom-novos');
  if (!kpiEl || !impactoEl) return;

  const { vendedorId, mesRef, cidadeFiltro } = ctx || {};

  if (d.semBase) {
    kpiEl.innerHTML = '<div class="kpi-card" style="grid-column:1/-1; text-align:center; padding:32px;">' +
      '<div style="font-size:16px; font-weight:600; margin-bottom:8px;">Sem base comparativa</div>' +
      '<div style="color:#888; font-size:13px;">Não há dados do período anterior importados para este filtro.</div>' +
      '</div>';
    impactoEl.innerHTML = '';
    if (perdasEl) perdasEl.innerHTML = '';
    if (novosEl) novosEl.innerHTML = '';
    return;
  }

  const varCor = d.variacaoPct >= 0 ? 'var(--af-verde)' : 'var(--af-vermelho)';
  const varSinal = d.variacaoPct >= 0 ? '+' : '';
  const pctTxt = varSinal + d.variacaoPct.toFixed(1) + '%';

  const diaTxt = String(d.diaRef).padStart(2, '0');
  const mesAntNome = MESES[parseInt(d.mesAnt.split('-')[1], 10) - 1];
  const janelaLabel = d.ehMesCorrente ? `01–${diaTxt}` : 'fechado';

  const fechadoInfo = (d.ehMesCorrente && Math.abs((d.fatAntCompleto || 0) - (d.totalAnt || 0)) > 1)
    ? ` · Fechado: ${fmtBRL(d.fatAntCompleto)}`
    : '';

  let projHint = `${d.pedidosAt} pedidos`;
  let projCor = 'var(--af-t3)';
  if (d.ehMesCorrente) {
    if (d.meta > 0) {
      const dentro = d.fatProjetado >= d.meta;
      projCor = dentro ? 'var(--af-verde)' : 'var(--af-vermelho)';
      projHint = `Projeção: ${fmtBRL(d.fatProjetado)} ${dentro ? '▲' : '▼'} ${((d.fatProjetado / d.meta) * 100).toFixed(0)}% da meta`;
    } else {
      projCor = '#64748b';
      projHint = `Projeção de fechamento: ${fmtBRL(d.fatProjetado)}`;
    }
  }

  const pctRealizado = d.meta > 0 ? ((d.totalAt / d.meta) * 100).toFixed(0) : null;
  let metaHint = 'Sem meta para este filtro';
  if (d.meta > 0) {
    if (d.ehMesCorrente) {
      metaHint = d.fatProjetado >= d.meta
        ? 'Projeção atinge a meta 🎉'
        : `Faltam ${fmtBRL(Math.max(0, d.meta - d.fatProjetado))} na projeção`;
    } else {
      metaHint = d.totalAt >= d.meta
        ? 'Meta atingida 🎉'
        : `Faltam ${fmtBRL(Math.max(0, d.meta - d.totalAt))}`;
    }
  }

  kpiEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-header">MÊS ANTERIOR (${janelaLabel})</div>
      <div class="kpi-value">${fmtBRL(d.totalAnt)}</div>
      <div class="kpi-hint">${mesAntNome} · ${d.pedidosAnt} pedidos${fechadoInfo}</div>
    </div>
    <div class="kpi-card" style="border-left:3px solid ${varCor};">
      <div class="kpi-header">${d.ehMesCorrente ? `MÊS ATUAL (${janelaLabel})` : 'MÊS ATUAL (realizado)'}</div>
      <div class="kpi-value">${fmtBRL(d.totalAt)}</div>
      <div class="kpi-hint" style="color:${projCor}; font-weight:600;">${projHint}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-header">VARIAÇÃO (MESMA JANELA)</div>
      <div class="kpi-value" style="color:${varCor}">${pctTxt}</div>
      <div class="kpi-hint">${d.variacaoRS >= 0 ? '+' : ''}${fmtBRL(d.variacaoRS)} · 01–${diaTxt}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-header">META ${d.meta > 0 ? `(${pctRealizado}% realizado)` : ''}</div>
      <div class="kpi-value">${d.meta > 0 ? fmtBRL(d.meta) : '—'}</div>
      <div class="kpi-hint">${metaHint}</div>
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

  removerGradeEstaticaMoM();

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

  if (!toggleEl) toggleEl = document.getElementById('mom-toggle-visao');
  if (toggleEl) {
    toggleEl.innerHTML = `
      <button class="chip ${visaoListas === 'clientes' ? 'active' : ''}" onclick="window._mudarVisaoMoM('clientes')">Por Cliente</button>
      <button class="chip ${visaoListas === 'cidades' ? 'active' : ''}" onclick="window._mudarVisaoMoM('cidades')">Por Cidade</button>
    `;
  }

  const painelPerdas = document.getElementById('painel-lista-perdas');
  const painelNovos = document.getElementById('painel-lista-novos');
  const painelCidPerdas = document.getElementById('painel-lista-cidades-perdas');
  const painelCidNovos = document.getElementById('painel-lista-cidades-novos');
  if (painelPerdas) painelPerdas.style.display = visaoListas === 'clientes' ? 'block' : 'none';
  if (painelNovos) painelNovos.style.display = visaoListas === 'clientes' ? 'block' : 'none';
  if (painelCidPerdas) painelCidPerdas.style.display = visaoListas === 'cidades' ? 'block' : 'none';
  if (painelCidNovos) painelCidNovos.style.display = visaoListas === 'cidades' ? 'block' : 'none';

  const perdasDiv = document.getElementById('mom-perdas');
  const novosDiv = document.getElementById('mom-novos');
  const cidPerdasDiv = document.getElementById('mom-cidades-perdas');
  const cidNovosDiv = document.getElementById('mom-cidades-novos');

  if (perdasDiv) perdasDiv.innerHTML = renderListaClientes([...d.perdidos, ...d.cairam], 'Nenhum cliente perdido ou em queda.', 'neg');
  if (novosDiv) novosDiv.innerHTML = renderListaClientes([...d.novos, ...d.cresceram], 'Nenhum cliente novo ou em crescimento.', 'pos');
  if (cidPerdasDiv) cidPerdasDiv.innerHTML = renderListaCidades(d.cidadesQueda, 'Nenhuma cidade em queda.', 'neg');
  if (cidNovosDiv) cidNovosDiv.innerHTML = renderListaCidades(d.cidadesCrescimento, 'Nenhuma cidade em crescimento.', 'pos');

  requestAnimationFrame(() => renderImpactoChart(d, sumCairam, sumCresceram));

  const btnRelatorio = document.getElementById('btn-relatorio-mom');
  if (btnRelatorio) {
    btnRelatorio.onclick = () => {
      const mesNome = MESES[parseInt((mesRef || d.mesRef).split('-')[1], 10) - 1];
      const nomeVendedor = (vendedorId === 'all' || !vendedorId) ? 'Todo o Time' : (state.vendedores.find(v => v.id === vendedorId)?.nome || '—');
      const nomeCidade = cidadeFiltro ? cidadeFiltro : 'Todas as Cidades';

      const subTitulo = `Mês: ${mesNome} / ${(mesRef || d.mesRef).split('-')[0]} | Janela: 01–${diaTxt} | Vendedor: ${nomeVendedor} | Cidade: ${nomeCidade}`;

      let html = '';

      html += `<table style="margin-bottom: 20px;">
        <thead>
          <tr>
            <th style="background:#f1f5f9; color:#333; text-align:center;">Mês Anterior (01–${diaTxt})</th>
            <th style="background:#f1f5f9; color:#333; text-align:center;">Mês Atual (01–${diaTxt})</th>
            <th style="background:#f1f5f9; color:#333; text-align:center;">Variação</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="text-align:center; font-size:14px; font-weight:bold;">${fmtBRL(d.totalAnt)}</td>
            <td style="text-align:center; font-size:14px; font-weight:bold; color:${d.variacaoRS >= 0 ? '#16A34A' : '#DC2626'}">${fmtBRL(d.totalAt)}</td>
            <td style="text-align:center; font-size:14px; font-weight:bold; color:${d.variacaoRS >= 0 ? '#16A34A' : '#DC2626'}">
              ${d.variacaoRS >= 0 ? '▲' : '▼'} ${d.variacaoPct.toFixed(1)}%
            </td>
          </tr>
        </tbody>
      </table>`;

      if (d.ehMesCorrente) {
        const corProj = d.meta > 0 ? (d.fatProjetado >= d.meta ? '#16A34A' : '#DC2626') : '#666';
        html += `<p style="font-size:11px; color:${corProj}; margin-top:-12px; margin-bottom:16px; text-align:center; font-weight:600;">
          Projeção de fechamento: <b>${fmtBRL(d.fatProjetado)}</b>${d.meta > 0 ? ` (${((d.fatProjetado / d.meta) * 100).toFixed(0)}% da meta)` : ''}
        </p>`;
      }

      if (d.ajusteErp !== 0) {
        html += `<p style="font-size:11px; color:#666; margin-top:-12px; margin-bottom:16px;">*Inclui ${fmtBRL(Math.abs(d.ajusteErp))} em ajustes de ERP não mapeados.</p>`;
      }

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
          html += `<tr><td>${escapeHtml(c.nome)}</td><td>${escapeHtml(c.cidade || '—')}</td><td class="num" style="color:#DC2626; font-weight:bold;">${fmtBRL(c.delta)}</td></tr>`;
        });
        html += `</tbody></table>`;
      }

      const topCrescimento = [...d.novos, ...d.cresceram].slice(0, 5);
      if (topCrescimento.length > 0) {
        html += `<h4 style="color:#16A34A; margin: 15px 0 5px 0;">Top 5 Clientes em Crescimento</h4>`;
        html += `<table><thead><tr><th>Cliente</th><th>Cidade</th><th class="num">Valor Ganho</th></tr></thead><tbody>`;
        topCrescimento.forEach(c => {
          html += `<tr><td>${escapeHtml(c.nome)}</td><td>${escapeHtml(c.cidade || '—')}</td><td class="num" style="color:#16A34A; font-weight:bold;">+${fmtBRL(c.delta)}</td></tr>`;
        });
        html += `</tbody></table>`;
      }

      if (d.cidadesQueda.length > 0 || d.cidadesCrescimento.length > 0) {
        html += `<h4 style="margin: 20px 0 5px 0;">Destaques por Cidade</h4>`;
        html += `<table><thead><tr><th>Cidade</th><th>Status</th><th class="num">Variação</th></tr></thead><tbody>`;

        d.cidadesQueda.slice(0, 3).forEach(c => {
          html += `<tr><td>${escapeHtml(c.nome)}</td><td style="color:#DC2626;">Em Queda</td><td class="num" style="color:#DC2626; font-weight:bold;">${fmtBRL(c.delta)}</td></tr>`;
        });
        d.cidadesCrescimento.slice(0, 3).forEach(c => {
          html += `<tr><td>${escapeHtml(c.nome)}</td><td style="color:#16A34A;">Crescimento</td><td class="num" style="color:#16A34A; font-weight:bold;">+${fmtBRL(c.delta)}</td></tr>`;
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
  if (!selVend || !selMes || !selCidade) return;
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
    const isMigrou = c.nome.indexOf('(Migrou p/') >= 0;

    let detalhe = '';

    if (tipo === 'neg') {
      if (c.valorAtual <= 0) {
        if (isMigrou) detalhe = `⚠️ Carteira transferida.`;
        else if (c.valorAtual < 0) detalhe = `Estorno/ajuste negativo no período.`;
        else detalhe = `Não comprou no período (era ${fmtBRL(c.valorAnterior)}).`;
      } else {
        detalhe = `Caiu de ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}`;
      }
    } else {
      if (c.valorAnterior <= 0) {
        detalhe = c.isRecuperado ? `Reativado · comprou ${fmtBRL(c.valorAtual)}` : `Novo cliente · comprou ${fmtBRL(c.valorAtual)}`;
      } else {
        detalhe = `Aumentou de ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}`;
      }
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
    titulo = 'Clientes Perdidos';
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

    if (c.valorAtual < 0) {
      detalhe = `Estorno/ajuste negativo no período (anterior: ${fmtBRL(c.valorAnterior)}).`;
      corDetalhe = 'var(--af-vermelho)';
    } else if (c.valorAtual === 0) {
      detalhe = isMigrou ? `Carteira transferida para outro vendedor` : `Não comprou neste período (Churn real)`;
      corDetalhe = isMigrou ? 'var(--af-amarelo)' : 'var(--af-vermelho)';
    } else if (c.valorAnterior <= 0) {
      detalhe = c.isRecuperado
        ? `Reativado · comprou ${fmtBRL(c.valorAtual)} neste período.`
        : `Novo cliente · comprou ${fmtBRL(c.valorAtual)} neste período.`;
      corDetalhe = '#166534';
    } else if (delta > 0) {
      detalhe = `Faturamento aumentou de ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}.`;
      corDetalhe = '#166534';
    } else {
      detalhe = `Faturamento caiu de ${fmtBRL(c.valorAnterior)} para ${fmtBRL(c.valorAtual)}.`;
      corDetalhe = 'var(--af-vermelho)';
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

  if (tipo === 'perdidos') { listaOriginal = d.perdidos; titulo = 'Clientes Perdidos'; }
  else if (tipo === 'cairam') { listaOriginal = d.cairam; titulo = 'Clientes em Queda'; }
  else if (tipo === 'novos') { listaOriginal = d.novos; titulo = 'Novos / Reativados'; }
  else if (tipo === 'cresceram') { listaOriginal = d.cresceram; titulo = 'Clientes em Aumento'; }

  const lista = (listaOriginal || []).filter(c => !c.isAjuste);
  const selVend = document.getElementById('mom-vendedor');
  const selMes = document.getElementById('mom-mes');
  const selCidade = document.getElementById('mom-cidade');

  const mesVal = selMes?.value || d.mesRef;
  const mesNome = MESES[parseInt(mesVal.split('-')[1], 10) - 1];
  const nomeVendedor = (selVend?.value === 'all' || !selVend?.value) ? 'Todo o Time' : (state.vendedores.find(v => v.id === selVend.value)?.nome || '—');
  const nomeCidade = selCidade?.value ? selCidade.value : 'Todas as Cidades';
  const subTitulo = `Mês: ${mesNome} | Janela: 01–${String(d.diaRef).padStart(2, '0')} | Vendedor: ${nomeVendedor} | Cidade: ${nomeCidade}`;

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
    html += `<td>${escapeHtml(c.cidade || '—')}</td>`;
    html += `<td class="num" style="color:${c.delta >= 0 ? '#16A34A' : '#DC2626'}; font-weight:bold;">${c.delta > 0 ? '+' : ''}${fmtBRL(c.delta)}</td>`;
    html += '</tr>';
  });

  html += '</tbody></table>';
  imprimirHTML(titulo, subTitulo, html);
};

// ============================================================
// 3. SUBTAB INTELIGÊNCIA GEOGRÁFICA
// ============================================================
function getMesesRange(mesStr, tipo) {
  const [ano, mes] = mesStr.split('-').map(Number);
  const hj = new Date();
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
  } else if (tipo === 'ano') {
    startMes = 1; endMes = 12;
  }

  if (ano === hj.getFullYear()) {
    const mesAtual = hj.getMonth() + 1;
    if (endMes > mesAtual) endMes = mesAtual;
  }

  const res = [];
  for (let m = startMes; m <= endMes; m++) {
    res.push(ano + '-' + String(m).padStart(2, '0'));
  }
  return res;
}

function getMesesAnterior(mesStr, tipo) {
  const cur = getMesesRange(mesStr, tipo);
  if (cur.length === 0) return [];
  const [ano, mes] = mesStr.split('-').map(Number);

  if (tipo === 'ano') {
    return cur.map(mk => (ano - 1) + '-' + mk.slice(5));
  }

  const [sAno, sMes] = cur[0].split('-').map(Number);
  let d = new Date(sAno, sMes - 1 - cur.length, 1);
  const res = [];
  for (let i = 0; i < cur.length; i++) {
    res.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
    d.setMonth(d.getMonth() + 1);
  }
  return res;
}

function renderAnaliseGeo() {
  const selMes = document.getElementById('geo-mes');
  const selTipo = document.getElementById('geo-periodo-tipo');
  const selCidade = document.getElementById('geo-cidade');
  if (!selMes || !selTipo) return;

  if (selMes.options.length === 0) {
    let opts = '';
    const hj = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(hj.getFullYear(), hj.getMonth() - i, 1);
      const val = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      const label = d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' }).toUpperCase();
      opts += `<option value="${val}">${label}</option>`;
    }
    selMes.innerHTML = opts;
  }

  if (selCidade) {
    const assinatura = 'esc=' + ui.escopoAtual + '|modo=' + (ui.modoVendedor || '');
    if (selCidade.options.length <= 1 || selCidade.dataset.assinatura !== assinatura) {
      let optsC = '<option value="">Todas as cidades</option>';
      cidadesNoEscopoAnalise().forEach(cid => {
        optsC += `<option value="${escapeHtml(cid)}">${escapeHtml(cid)}</option>`;
      });
      selCidade.innerHTML = optsC;
      selCidade.dataset.assinatura = assinatura;
    }
  }

  if (selMes.dataset.bind !== '1') {
    selMes.onchange = () => renderAnaliseGeo();
    selTipo.onchange = () => renderAnaliseGeo();
    if (selCidade) selCidade.onchange = () => renderAnaliseGeo();
    selMes.dataset.bind = '1';
  }

  const mesRef = selMes.value;
  const tipo = selTipo.value || 'mes';
  const cidadeFiltro = selCidade ? selCidade.value : '';

  if (!mesRef) return;

  const mesesAt = getMesesRange(mesRef, tipo);
  const mesesAnt = getMesesAnterior(mesRef, tipo);

  const adminIdsGeo = ui.incluirAdministrativos
    ? new Set()
    : new Set((state.vendedores || []).filter(v => v.papel === 'administrativo').map(v => v.id));

  const cidadesAt = {};
  const cidadesAnt = {};
  const clientesSetAt = {};
  const historicoCidades = {};

  const clientesPorNomeNorm = {};
  (state.clientes || []).forEach(c => {
    if (c.nome) clientesPorNomeNorm[normalizarNomeCliente(c.nome)] = c;
  });

  const ci = state.clientesImportacoes || [];

  if (ci.length > 0) {
    ci.forEach(r => {
      if (!r.periodoIni) return;
      if (!filialNoEscopo(r.filialId, ui.escopoAtual)) return;
      if (ui.modoVendedor && r.vendedor !== ui.modoVendedor) return;
      if (!ui.incluirAdministrativos && adminIdsGeo.has(r.vendedor)) return;

      const pIni = r.periodoIni.slice(0, 7);

      let cidRaw = r.cidade;
      if (!cidRaw || cidRaw === '_' || normalizarNomeCliente(cidRaw) === 'SEM CIDADE') {
        const cli = clientesPorNomeNorm[normalizarNomeCliente(r.nome)];
        cidRaw = cli && cli.cidade ? cli.cidade : CIDADE_FALLBACK;
      }
      if (!cidRaw || cidRaw === '_' || normalizarNomeCliente(cidRaw) === 'SEM CIDADE') cidRaw = CIDADE_FALLBACK;

      const ckObj = resolveCidadeKey(cidRaw);
      const ck = ckObj.key;

      if (cidadeFiltro && ck !== normalizarNomeCliente(cidadeFiltro)) return;

      const valor = r.valor || 0;

      if (mesesAt.includes(pIni)) {
        if (!cidadesAt[ck]) cidadesAt[ck] = { display: ckObj.display, valor: 0 };
        cidadesAt[ck].valor += valor;

        if (valor > 0) {
          if (!clientesSetAt[ck]) clientesSetAt[ck] = new Set();
          const cliKey = r.codigo ? 'c:' + r.codigo : 'n:' + (r.clienteNorm || normalizarNomeCliente(r.nome));
          clientesSetAt[ck].add(cliKey);
        }
      }
      if (mesesAnt.includes(pIni)) {
        if (!cidadesAnt[ck]) cidadesAnt[ck] = { display: ckObj.display, valor: 0 };
        cidadesAnt[ck].valor += valor;
      }

      if (!historicoCidades[ck]) historicoCidades[ck] = { display: ckObj.display, meses: {} };
      historicoCidades[ck].meses[pIni] = (historicoCidades[ck].meses[pIni] || 0) + valor;
    });
  } else {
    (state.cidades || []).forEach(c => {
      if (!c.mesKey) return;
      if (!filialNoEscopo(c.filialId, ui.escopoAtual)) return;
      if (!ui.incluirAdministrativos && adminIdsGeo.has(c.vendedor)) return;
      const ckObj = resolveCidadeKey(c.nome);
      const ck = ckObj.key;
      if (cidadeFiltro && ck !== normalizarNomeCliente(cidadeFiltro)) return;

      if (mesesAt.includes(c.mesKey)) {
        if (!cidadesAt[ck]) cidadesAt[ck] = { display: ckObj.display, valor: 0 };
        cidadesAt[ck].valor += (c.totalValor || 0);
      }
      if (mesesAnt.includes(c.mesKey)) {
        if (!cidadesAnt[ck]) cidadesAnt[ck] = { display: ckObj.display, valor: 0 };
        cidadesAnt[ck].valor += (c.totalValor || 0);
      }
      if (!historicoCidades[ck]) historicoCidades[ck] = { display: ckObj.display, meses: {} };
      historicoCidades[ck].meses[c.mesKey] = (historicoCidades[ck].meses[c.mesKey] || 0) + (c.totalValor || 0);
    });
  }

  const todasChaves = new Set([...Object.keys(cidadesAt), ...Object.keys(cidadesAnt)]);
  const listaCidades = Array.from(todasChaves).map(ck => {
    const valor = (cidadesAt[ck] && cidadesAt[ck].valor) || 0;
    const anterior = (cidadesAnt[ck] && cidadesAnt[ck].valor) || 0;
    const display = (cidadesAt[ck] && cidadesAt[ck].display) || (cidadesAnt[ck] && cidadesAnt[ck].display) || ck;
    return {
      key: ck,
      nome: display,
      valor,
      anterior,
      delta: valor - anterior,
      clientesAtivos: clientesSetAt[ck] ? clientesSetAt[ck].size : 0
    };
  });

  const arrayCidades = listaCidades
    .slice()
    .sort((a, b) => Math.max(b.valor, b.anterior) - Math.max(a.valor, a.anterior))
    .slice(0, 10);

  const tituloBarras = document.getElementById('geo-titulo-barras');
  if (tituloBarras) {
    tituloBarras.textContent = cidadeFiltro ? `Faturamento: ${cidadeFiltro}` : 'Top 10 Cidades (Faturamento / Maior Impacto)';
  }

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
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              afterLabel: (c) => {
                const item = arrayCidades[c.dataIndex];
                if (!item) return '';
                return `Anterior: ${fmtBRL(item.anterior)} · Variação: ${item.delta >= 0 ? '+' : ''}${fmtBRL(item.delta)}`;
              }
            }
          }
        },
        scales: {
          y: { ticks: { callback: v => 'R$ ' + (v / 1000).toFixed(0) + 'k' } },
          x: { grid: { display: false } }
        }
      }
    });
  }

  const top3 = arrayCidades.slice(0, 3);
  const labelsMeses = [];
  const datasetsLinhas = top3.map((c, i) => ({
    label: c.nome,
    data: [],
    borderColor: ['#2563eb', '#f59e0b', '#10b981'][i % 3],
    tension: 0.3,
    borderWidth: 2
  }));

  const [anoRef, mesRefNum] = mesRef.split('-').map(Number);
  const numMesesLinha = tipo === 'mes' ? 6 : Math.min(12, Math.max(3, mesesAt.length));
  const linhaMeses = [];
  for (let i = numMesesLinha - 1; i >= 0; i--) {
    const d = new Date(anoRef, mesRefNum - 1 - i, 1);
    const mk = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    linhaMeses.push({
      label: d.toLocaleString('pt-BR', { month: 'short' }).toUpperCase().replace('.', ''),
      mk
    });
  }
  linhaMeses.forEach(item => {
    labelsMeses.push(item.label);
    top3.forEach((c, idx) => {
      const h = historicoCidades[c.key];
      const val = (h && h.meses[item.mk]) || 0;
      datasetsLinhas[idx].data.push(val);
    });
  });

  const ctxLine = document.getElementById('chart-geo-linhas');
  if (ctxLine && typeof Chart !== 'undefined') {
    if (chartGeoLinhasInstance) chartGeoLinhasInstance.destroy();

    chartGeoLinhasInstance = new Chart(ctxLine, {
      type: 'line',
      data: { labels: labelsMeses, datasets: datasetsLinhas },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } } },
        scales: {
          y: { ticks: { callback: v => 'R$ ' + (v / 1000).toFixed(0) + 'k' } },
          x: { grid: { display: false } }
        }
      }
    });
  }

  const tbody = document.getElementById('tbody-geo-tabela');
  if (tbody) {
    const tabelaDados = listaCidades
      .filter(c => Math.abs(c.delta) > 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

    if (tabelaDados.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:20px; color:#888;">Nenhuma variação encontrada para este filtro.</td></tr>';
    } else {
      tbody.innerHTML = tabelaDados.map(c => {
        const isCresc = c.delta > 0;
        const cor = isCresc ? 'var(--af-verde)' : 'var(--af-vermelho)';
        const status = isCresc ? '🟢 Oportunidade / Crescimento' : '🔴 Risco / Queda';

        return `
          <tr>
            <td data-label="Cidade"><strong>${escapeHtml(c.nome)}</strong></td>
            <td class="num" data-label="Anterior">${fmtBRL(c.anterior)}</td>
            <td class="num" data-label="Atual">${fmtBRL(c.valor)}</td>
            <td class="num" data-label="Variação" style="color:${cor}; font-weight:bold;">${isCresc ? '+' : ''}${fmtBRL(c.delta)}</td>
            <td class="num" data-label="Clientes">${c.clientesAtivos}</td>
            <td data-label="Status">${status}</td>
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
    for (let i = 0; i < 4; i++) {
      const val = hj.getFullYear() - i;
      opts += `<option value="${val}">${val}</option>`;
    }
    selAno.innerHTML = opts;
  }

  if (selAno.dataset.bind !== '1') {
    selAno.onchange = () => renderAnaliseHeatmap();
    selAno.dataset.bind = '1';
  }

  const ano = parseInt(selAno.value, 10);
  const meses = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

  const vendedores = (state.vendedores || []).filter(v => {
    if (v.papel === 'administrativo' && !ui.incluirAdministrativos) return false;
    if (!filialNoEscopo(v.filialId, ui.escopoAtual)) return false;
    if (ui.modoVendedor && v.id !== ui.modoVendedor) return false;
    if (v.ativo) return true;
    return state.lancamentos.some(l =>
      l.vendedor === v.id &&
      l.data &&
      l.data.startsWith(ano + '-') &&
      filialNoEscopo(l.filialId, ui.escopoAtual)
    );
  });

  const matriz = {};
  vendedores.forEach(v => { matriz[v.id] = Array(12).fill(0); });

  let maxVal = 0;
  state.lancamentos.forEach(l => {
    if (!l.data || !l.data.startsWith(ano + '-')) return;
    if (!filialNoEscopo(l.filialId, ui.escopoAtual)) return;
    if (ui.modoVendedor && l.vendedor !== ui.modoVendedor) return;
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
      const displayVal = val > 0 ? (val >= 1000 ? (val / 1000).toFixed(0) + 'k' : val.toFixed(0)) : '-';

      html += `
        <td>
          <div class="heatmap-cell" style="background:${bg}; color:${corTexto};" title="${escapeHtml(v.nome)} em ${meses[i]}: ${fmtBRL(val)}">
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