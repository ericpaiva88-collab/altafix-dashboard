// ============================================================
// views/cliente360.js — Modal "Cliente 360"
// ============================================================

import { state, ui, session } from '../state.js';
import { fmtBRL, escapeHtml, fmtDataBR, isoDate, diffDias, normalizarNomeCliente, toast } from '../utils.js';
import { imprimirHTML } from './painel.js';
import { criarIndiceClientes, resolverClienteDaLigacao, compararLigacoesRecentePrimeiro, calcABCClientes, calcRFMScores } from '../calc.js';

const ROTULO_RFM = { campeao: 'Campeão', leal: 'Leal', promissor: 'Promissor', risco: 'Risco de perda', hibernando: 'Hibernando' };
const MESES_ABREV = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const ROTULO_STATUS = {
  prospeccao: 'Prospecção',
  retornar: 'Retornar',
  aguardando: 'Aguardando',
  venda: 'Venda',
  sem_interesse: 'Sem interesse'
};

const C360_MESES_TTL = 60 * 1000; // cache curto por cliente

function fmtMes(mk) {
  if (!mk || mk.length < 7) return mk || '—';
  const [a, m] = mk.split('-');
  const idx = parseInt(m, 10) - 1;
  return (MESES_ABREV[idx] || m) + '/' + a;
}

function fmtQtd(v) {
  const n = Number(v) || 0;
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

function fmtStatus(st) {
  return ROTULO_STATUS[st] || st || '—';
}

function mesIdx(mk) {
  const [a, m] = mk.split('-').map(Number);
  return a * 12 + (m - 1);
}

function fromMesIdx(idx) {
  const a = Math.floor(idx / 12);
  const m = ((idx % 12) + 12) % 12 + 1;
  return a + '-' + String(m).padStart(2, '0');
}

function addMes(mk, delta) {
  return fromMesIdx(mesIdx(mk) + delta);
}

function formatRangeMeses(ini, fim) {
  if (!ini || !fim) return '';
  const [a1, m1] = ini.split('-').map(Number);
  const [a2, m2] = fim.split('-').map(Number);
  const ab1 = MESES_ABREV[m1 - 1] || m1;
  const ab2 = MESES_ABREV[m2 - 1] || m2;
  if (a1 === a2) return `${ab1}–${ab2}/${a1}`;
  return `${ab1}/${a1}–${ab2}/${a2}`;
}

function badgeFicha(texto, tipo) {
  const cores = {
    ok: 'background:#DCFCE7;color:#166534;border-color:#86efac;',
    warn: 'background:#FEF3C7;color:#92400E;border-color:#fcd34d;',
    danger: 'background:#FEE2E2;color:#991B1B;border-color:#fca5a5;',
    neutral: 'background:#F1F5F9;color:#475569;border-color:#cbd5e1;'
  };
  return `<span style="display:inline-block;padding:2px 8px;border:1px solid #cbd5e1;border-radius:999px;font-size:11px;margin-right:4px;${cores[tipo] || cores.neutral}">${escapeHtml(texto)}</span>`;
}

// ------------------------------------------------------------
// Janela de meses (calendário) até o último mês com compra
// ------------------------------------------------------------
function construirMesesCalendario(vendasPorMes, n) {
  n = n || 5;
  const comVenda = Object.keys(vendasPorMes || {})
    .filter(mk => (vendasPorMes[mk].valor || 0) > 0 || (vendasPorMes[mk].qtd || 0) > 0)
    .sort()
    .reverse();
  if (comVenda.length === 0) return [];
  const ultimo = comVenda[0];
  const baseIdx = mesIdx(ultimo);
  const res = [];
  for (let i = 0; i < n; i++) {
    const mk = fromMesIdx(baseIdx - i);
    const info = vendasPorMes[mk] || { valor: 0, qtd: 0 };
    res.push({ mk, valor: info.valor, qtd: info.qtd });
  }
  return res;
}

// ------------------------------------------------------------
// Linha de MoM ou Retomada (mesma regra para modal e impressão)
// ------------------------------------------------------------
function construirLinhaMomOuRetomada(mesesCalendario, vendasPorMes) {
  if (!mesesCalendario || mesesCalendario.length === 0) return null;

  const comVenda = Object.keys(vendasPorMes || {})
    .filter(mk => (vendasPorMes[mk].valor || 0) > 0 || (vendasPorMes[mk].qtd || 0) > 0)
    .sort()
    .reverse();
  if (comVenda.length === 0) return null;

  const atual = mesesCalendario[0];

  // Só uma compra registrada no histórico
  if (comVenda.length === 1) {
    return {
      html: `Última compra em ${escapeHtml(fmtMes(atual.mk))} (<strong>${fmtBRL(atual.valor)}</strong>). Sem compras anteriores registradas.`
    };
  }

  const anteriorMes = mesesCalendario[1];

  // Caso 1: meses consecutivos (mês anterior também teve venda) → MoM
  if (anteriorMes && ((anteriorMes.valor || 0) > 0 || (anteriorMes.qtd || 0) > 0)) {
    if (anteriorMes.valor > 0) {
      const pct = ((atual.valor - anteriorMes.valor) / anteriorMes.valor) * 100;
      const seta = pct >= 0 ? '▲' : '▼';
      const cor = pct >= 0 ? '#16A34A' : '#DC2626';
      return {
        html: `<strong>MoM:</strong> ${escapeHtml(fmtMes(atual.mk))} <strong>${fmtBRL(atual.valor)}</strong> vs ${escapeHtml(fmtMes(anteriorMes.mk))} ${fmtBRL(anteriorMes.valor)} · <span style="color:${cor};font-weight:bold;">${seta} ${Math.abs(pct).toFixed(1)}%</span>`
      };
    }
    return {
      html: `<strong>MoM:</strong> ${escapeHtml(fmtMes(atual.mk))} <strong>${fmtBRL(atual.valor)}</strong> vs ${escapeHtml(fmtMes(anteriorMes.mk))} sem faturamento no mês anterior.`
    };
  }

  // Caso 2: houve pausa (mês anterior zerado) → Retomada
  const prevMk = comVenda[1]; // última compra antes da pausa
  const prevInfo = vendasPorMes[prevMk] || { valor: 0, qtd: 0 };
  const idxAtual = mesIdx(atual.mk);
  const idxPrev = mesIdx(prevMk);
  const gap = Math.max(1, idxAtual - idxPrev - 1);
  const pausaIni = fromMesIdx(idxPrev + 1);
  const pausaFim = fromMesIdx(idxAtual - 1);
  const pausaTxt = gap === 1
    ? `1 mês sem comprar (${escapeHtml(fmtMes(pausaIni))})`
    : `${gap} meses sem comprar (${escapeHtml(formatRangeMeses(pausaIni, pausaFim))})`;

  let comparacao = '';
  if (prevInfo.valor > 0) {
    const pct = ((atual.valor - prevInfo.valor) / prevInfo.valor) * 100;
    const seta = pct >= 0 ? '▲' : '▼';
    const cor = pct >= 0 ? '#16A34A' : '#DC2626';
    comparacao = `Última compra anterior: ${escapeHtml(fmtMes(prevMk))} (${fmtBRL(prevInfo.valor)} · <span style="color:${cor};font-weight:bold;">${seta} ${Math.abs(pct).toFixed(1)}%</span>).`;
  } else {
    comparacao = `Última compra anterior: ${escapeHtml(fmtMes(prevMk))} (sem faturamento).`;
  }

  return {
    html: `<strong>Retomada:</strong> voltou a comprar em ${escapeHtml(fmtMes(atual.mk))} (<strong>${fmtBRL(atual.valor)}</strong>) após ${pausaTxt}. ${comparacao}`
  };
}

function garantirEstilosC360() {
  if (document.getElementById('c360-styles')) return;
  const style = document.createElement('style');
  style.id = 'c360-styles';
  style.textContent = `
    .c360-grid { display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 20px; }
    .c360-card { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:16px; margin-bottom:12px; }
    .c360-card-title { font-size:11px; font-weight:600; color:#64748b; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.3px; }
    .c360-kpi-row { display:flex; justify-content:space-between; padding:6px 0; font-size:12px; border-bottom:1px solid #f1f5f9; gap:8px; }
    .c360-kpi-row:last-child { border-bottom:none; }
    .c360-kpi-row span { color:#64748b; white-space:nowrap; }
    .c360-badges { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px; }
    .c360-lig-item { padding:6px 0; border-bottom:1px solid #e2e8f0; font-size:12px; }
    .c360-lig-item:last-child { border-bottom:none; }
    .c360-lig-head { display:flex; justify-content:space-between; align-items:center; gap:8px; }
    .c360-lig-obs { color:#475569; font-size:11px; margin-top:3px; word-break:break-word; }
    .c360-vazia { padding:8px; color:#888; font-size:12px; text-align:center; }
    .c360-actions { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
    .c360-prod-item { display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid #f1f5f9; font-size:12px; gap:8px; }
    .c360-prod-item:last-child { border-bottom:none; }
    .c360-prod-desc { flex:1; overflow:hidden; }
    .c360-prod-sub { font-size:10px; color:#888; }
    .c360-prod-val { font-weight:600; white-space:nowrap; }
    .c360-qtd { font-weight:400; color:#94a3b8; font-size:11px; margin-left:4px; white-space:nowrap; }
    .c360-mom { font-size:11px; color:#475569; margin-top:8px; padding-top:8px; border-top:1px dashed #e2e8f0; line-height:1.45; }
    .c360-mes-zero { opacity:0.55; }
    @media (max-width: 900px) {
      .c360-grid { grid-template-columns: 1fr !important; gap: 12px; }
      .c360-header { padding: 12px 16px !important; flex-direction: column; align-items: stretch; }
      .c360-body { padding: 12px 16px !important; }
      .c360-actions { width: 100%; }
      .c360-actions button { flex: 1 1 calc(50% - 4px); }
    }
  `;
  document.head.appendChild(style);
}

// ------------------------------------------------------------
// Carregamento sob demanda dos meses (Supabase + fallback local)
// ------------------------------------------------------------
async function fetchAllPaginadoCliente360(buildQuery) {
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

async function obterMesesCliente(clienteNorm, force = false) {
  if (!state._c360MesesCache) state._c360MesesCache = {};
  const cached = state._c360MesesCache[clienteNorm];
  if (!force && cached && (Date.now() - cached.ts) < C360_MESES_TTL) {
    return cached.data;
  }

  let vendasPorMes = {};
  let origem = 'none';
  const sb = session && session.sb;

  if (sb) {
    try {
      const data = await fetchAllPaginadoCliente360(() =>
        sb
          .from('vendas_itens_mom')
          .select('filial_id, periodo_ini, periodo_fim, cliente_norm, vendedor_id, valor, qtd')
          .eq('cliente_norm', clienteNorm)
          .order('periodo_fim', { ascending: false })
          .order('periodo_ini', { ascending: false })
          .order('filial_id', { ascending: true })
          .order('vendedor_id', { ascending: true })
      );
      if (data && data.length > 0) {
        data.forEach(v => {
          const pf = v.periodo_fim || v.periodo_ini || '';
          const mk = pf.slice(0, 7);
          if (!mk) return;
          if (!vendasPorMes[mk]) vendasPorMes[mk] = { valor: 0, qtd: 0 };
          vendasPorMes[mk].valor += Number(v.valor) || 0;
          vendasPorMes[mk].qtd += Number(v.qtd) || 0;
        });
        origem = 'supabase';
      }
    } catch (e) {
      console.warn('[Cliente360] falha ao buscar vendas_itens_mom:', e);
    }
  }

  // Fallback local se a consulta falhar ou vier vazia
  if (Object.keys(vendasPorMes).length === 0) {
    (state.vendasItens || []).forEach(v => {
      const cn = v.clienteNorm || v.cliente_norm;
      if (cn !== clienteNorm) return;
      const pf = v.periodoFim || v.periodo_fim || '';
      const mk = pf.slice(0, 7);
      if (!mk) return;
      if (!vendasPorMes[mk]) vendasPorMes[mk] = { valor: 0, qtd: 0 };
      vendasPorMes[mk].valor += Number(v.valor) || 0;
      vendasPorMes[mk].qtd += Number(v.qtd) || 0;
    });
    if (Object.keys(vendasPorMes).length > 0) origem = 'local';
  }

  const mesesCalendario = construirMesesCalendario(vendasPorMes, 5);
  const linhaMom = construirLinhaMomOuRetomada(mesesCalendario, vendasPorMes);

  const result = { vendasPorMes, mesesCalendario, linhaMom, origem };
  state._c360MesesCache[clienteNorm] = { ts: Date.now(), data: result };
  return result;
}

async function carregarMesesParaModal(clienteNorm, modal) {
  const listaEl = modal.querySelector('#c360-meses-lista');
  const momEl = modal.querySelector('#c360-mom-box');
  if (!listaEl || !momEl) return;
  modal.dataset.c360Norm = clienteNorm;

  try {
    const { mesesCalendario, linhaMom } = await obterMesesCliente(clienteNorm);
    if (modal.dataset.c360Norm !== clienteNorm) return; // modal trocou de cliente

    if (!mesesCalendario || mesesCalendario.length === 0) {
      listaEl.innerHTML = '<div class="c360-vazia">Sem vendas registradas.</div>';
      momEl.innerHTML = '';
      return;
    }

    listaEl.innerHTML = mesesCalendario.map(x => {
      const zero = x.valor === 0 && x.qtd === 0;
      return `
        <div class="c360-kpi-row ${zero ? 'c360-mes-zero' : ''}">
          <span>${escapeHtml(fmtMes(x.mk))}</span>
          <strong>${fmtBRL(x.valor)}<span class="c360-qtd">· ${fmtQtd(x.qtd)} un.</span></strong>
        </div>
      `;
    }).join('');

    momEl.innerHTML = linhaMom ? `<div class="c360-mom">${linhaMom.html}</div>` : '';
  } catch (e) {
    console.error('[Cliente360] meses modal:', e);
    listaEl.innerHTML = '<div class="c360-vazia">Erro ao carregar meses.</div>';
    momEl.innerHTML = '';
  }
}

// ------------------------------------------------------------
// Abertura do modal
// ------------------------------------------------------------
export function abrirCliente360(clienteId) {
  garantirEstilosC360();

  const cli = state.clientes.find(c => c.id === clienteId);
  if (!cli) { toast('⚠ Cliente não encontrado.'); return; }

  if (cli.abcCliente === undefined) calcABCClientes(state.clientes);
  if (cli.rfm_segmento === undefined) calcRFMScores(state.clientes);

  const norm = normalizarNomeCliente(cli.nome);
  const vendedor = state.vendedores.find(v => v.id === cli.vendedor);
  const hoje = isoDate(new Date());
  const diasSemComprar = cli.ultimaCompra ? diffDias(cli.ultimaCompra, hoje) : null;
  const ticketMedio = cli.numCompras > 0 ? (cli.valorTotal / cli.numCompras) : 0;

  let statusLabel = 'Sem dados', statusCor = 'neutral';
  if (cli.ultimaCompra) {
    if (diasSemComprar <= 15) { statusLabel = 'Ativo'; statusCor = 'ok'; }
    else if (diasSemComprar <= 60) { statusLabel = 'Atenção'; statusCor = 'warn'; }
    else { statusLabel = 'Em risco'; statusCor = 'danger'; }
  }

  // Ligações (mesma identificação da Agenda)
  const idxCli = criarIndiceClientes(state.clientes);
  const ligacoes = (state.ligacoes || []).filter(l => resolverClienteDaLigacao(l, idxCli) === cli);
  ligacoes.sort(compararLigacoesRecentePrimeiro);
  const ligacoesRecentes = ligacoes.slice(0, 5);
  const observacoes = ligacoes.filter(l => l.obs && l.obs.trim()).slice(0, 8);

  // Telefone (cadastro primeiro, ligação como fallback)
  let tel = cli.telefone || '';
  if (!tel) {
    const comFone = ligacoes.find(l => l.telefone);
    if (comFone) tel = comFone.telefone;
  }

  // Nome do vendedor para o Zap
  let nomeVendedorZap = '';
  if (session.vendedor && session.vendedor.papel !== 'diretor') nomeVendedorZap = session.vendedor.nome;
  else if (ui.modoVendedor) {
    const vModo = state.vendedores.find(x => x.id === ui.modoVendedor);
    if (vModo) nomeVendedorZap = vModo.nome;
  } else if (vendedor) nomeVendedorZap = vendedor.nome;

  // Modal (cria só uma vez)
  let modal = document.getElementById('modal-cliente-360');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-cliente-360';
    modal.className = 'modal';
    modal.innerHTML = '<div class="modal-content" style="max-width:1100px;padding:0;height:90vh;display:flex;flex-direction:column;overflow:hidden;"></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target.id === 'modal-cliente-360') modal.classList.remove('show'); });
  }
  const mc = modal.querySelector('.modal-content');

  const btnZapHtml = tel
    ? `<button class="btn btn-sm" data-c360="whatsapp" style="background:#25D366;color:#fff;border-color:#25D366;">💬 WhatsApp</button>`
    : `<button class="btn btn-sm" data-c360="whatsapp" style="background:#e2e8f0;color:#94a3b8;border-color:#cbd5e1;">💬 Sem fone</button>`;

  mc.innerHTML = `
    <div class="c360-header" style="padding:16px 24px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
      <div style="min-width:0;">
        <h2 style="font-size:20px;margin:0;">${escapeHtml(cli.nome)}</h2>
        <p style="font-size:12px;margin:4px 0 0;color:#64748b;">
          ${cli.codigo ? `[${escapeHtml(cli.codigo)}] ` : ''}${escapeHtml(cli.cidade || '—')}
          ${vendedor ? ' · Vendedor: ' + escapeHtml(vendedor.nome) : ''}
        </p>
      </div>
      <div class="c360-actions">
        ${btnZapHtml}
        <button class="btn btn-sm btn-primary" data-c360="ligar">📞 Nova ligação</button>
        <button class="btn btn-sm" data-c360="imprimir">🖨️ Imprimir</button>
        <button class="btn btn-sm" data-c360="fechar">Fechar</button>
      </div>
    </div>
    <div class="c360-body" style="padding:20px 24px;overflow-y:auto;flex:1;">
      <div class="c360-grid">
        <div>
          <div style="font-size:13px;font-weight:700;margin-bottom:12px;">📊 Perfil</div>
          <div class="c360-card">
            <div class="c360-badges">
              <span class="badge ${statusCor}">${statusLabel}</span>
              <span class="badge neutral">ABC ${escapeHtml(cli.abcCliente || '—')}</span>
              <span class="badge neutral">${escapeHtml(ROTULO_RFM[cli.rfm_segmento] || '—')}</span>
            </div>
            <div class="c360-kpi-row"><span>Última compra</span><strong>${cli.ultimaCompra ? fmtDataBR(cli.ultimaCompra) : '—'}${diasSemComprar != null ? ' (' + diasSemComprar + 'd)' : ''}</strong></div>
            <div class="c360-kpi-row"><span>Valor total</span><strong>${fmtBRL(cli.valorTotal || 0)}</strong></div>
            <div class="c360-kpi-row"><span>Nº compras</span><strong>${cli.numCompras || 0}</strong></div>
            <div class="c360-kpi-row"><span>Ticket médio</span><strong>${fmtBRL(ticketMedio)}</strong></div>
            <div class="c360-kpi-row"><span>Média mensal</span><strong>${fmtBRL(cli.valorMedioMensal || 0)}</strong></div>
            <div class="c360-kpi-row"><span>Telefone</span><strong>${escapeHtml(tel || '—')}</strong></div>
          </div>
        </div>
        <div>
          <div style="font-size:13px;font-weight:700;margin-bottom:12px;">💰 Vendas</div>
          <div class="c360-card">
            <div class="c360-card-title">Últimos 5 meses <span style="font-weight:400;text-transform:none;letter-spacing:0;color:#94a3b8;">— faturamento e peças (todos os itens)</span></div>
            <div id="c360-meses-lista"><div class="c360-vazia">Carregando…</div></div>
            <div id="c360-mom-box"></div>
          </div>
          <div class="c360-card">
            <div class="c360-card-title">Top 5 produtos <span style="font-weight:400;text-transform:none;letter-spacing:0;color:#94a3b8;">— por faturamento</span></div>
            <div id="c360-top-produtos"><div class="c360-vazia">Carregando…</div></div>
          </div>
        </div>
        <div>
          <div style="font-size:13px;font-weight:700;margin-bottom:12px;">📞 Relacionamento</div>
          <div class="c360-card">
            <div class="c360-card-title">Últimas ligações</div>
            ${ligacoesRecentes.length ? ligacoesRecentes.map(l => `
              <div class="c360-lig-item">
                <div class="c360-lig-head">
                  <span>${fmtDataBR(l.data)}</span>
                  <strong>${escapeHtml(fmtStatus(l.status))}</strong>
                </div>
                ${l.obs ? '<div class="c360-lig-obs">' + escapeHtml(l.obs) + '</div>' : ''}
              </div>
            `).join('') : '<div class="c360-vazia">Sem ligações registradas.</div>'}
          </div>
          <div class="c360-card">
            <div class="c360-card-title">Observações</div>
            ${observacoes.length ? observacoes.map(o => `
              <div class="c360-lig-item">
                <div style="font-size:10px;color:#888;">${fmtDataBR(o.data)}</div>
                <div class="c360-lig-obs">${escapeHtml(o.obs)}</div>
              </div>
            `).join('') : '<div class="c360-vazia">Sem observações.</div>'}
          </div>
        </div>
      </div>
    </div>
  `;

  mc.querySelector('[data-c360="whatsapp"]').onclick = () => {
    if (!tel) { toast('⚠ Cliente sem telefone cadastrado.'); return; }
    if (window._abrirWhatsApp) window._abrirWhatsApp(tel, cli.nome, nomeVendedorZap);
  };
  mc.querySelector('[data-c360="ligar"]').onclick = () => {
    if (!window._abrirModalLigacao) return;
    modal.classList.remove('show');
    window._abrirModalLigacao(null, {
      empresa: cli.nome,
      codigo: cli.codigo || '',
      cidade: cli.cidade || '',
      estado: cli.uf || 'PA',
      vendedor: cli.vendedor || ui.modoVendedor || '',
      telefone: tel || ''
    });
  };
  mc.querySelector('[data-c360="imprimir"]').onclick = async () => {
    await imprimirFichaCliente(cli, ligacoesRecentes, tel);
  };
  mc.querySelector('[data-c360="fechar"]').onclick = () => modal.classList.remove('show');

  modal.classList.add('show');

  // Carrega meses sob demanda (mostra na hora se tiver cache; senão busca no Supabase)
  carregarMesesParaModal(norm, modal);
  // Top 5 produtos na view paginada
  carregarTopProdutos(norm);
}

// ------------------------------------------------------------
// Ficha impressa
// ------------------------------------------------------------
async function imprimirFichaCliente(cli, ligacoesRecentes, tel) {
  if (cli.abcCliente === undefined) calcABCClientes(state.clientes);
  if (cli.rfm_segmento === undefined) calcRFMScores(state.clientes);

  const norm = normalizarNomeCliente(cli.nome);
  const hoje = isoDate(new Date());
  const dias = cli.ultimaCompra ? diffDias(cli.ultimaCompra, hoje) : null;
  const ticketMedio = cli.numCompras > 0 ? (cli.valorTotal / cli.numCompras) : 0;
  const vendedor = state.vendedores.find(v => v.id === cli.vendedor);

  let statusLabel = 'Sem dados', statusCor = 'neutral';
  if (cli.ultimaCompra) {
    if (dias <= 15) { statusLabel = 'Ativo'; statusCor = 'ok'; }
    else if (dias <= 60) { statusLabel = 'Atenção'; statusCor = 'warn'; }
    else { statusLabel = 'Em risco'; statusCor = 'danger'; }
  }

  const sub = [
    cli.codigo ? '[' + cli.codigo + ']' : '',
    cli.cidade || '',
    vendedor ? 'Vendedor: ' + vendedor.nome : '',
    tel ? 'Tel: ' + tel : ''
  ].filter(Boolean).join(' · ');

  // Garante meses e Top 5 (mesmo se o usuário clicou Imprimir antes de terminar o carregamento da tela)
  let mesesInfo = { mesesCalendario: [], linhaMom: null };
  try {
    mesesInfo = await obterMesesCliente(norm);
  } catch (e) {
    console.error('[Cliente360] meses (impressão):', e);
  }
  const mesesCalendario = mesesInfo.mesesCalendario || [];
  const linhaMom = mesesInfo.linhaMom || null;

  let topProd = null;
  try {
    topProd = await buscarTopProdutos(norm);
  } catch (e) {
    console.error('[Cliente360] top produtos (impressão):', e);
    topProd = null;
  }

  let html = '';

  // Selos
  html += `<div style="margin-bottom:14px;">`;
  html += badgeFicha(statusLabel, statusCor);
  html += badgeFicha('ABC ' + (cli.abcCliente || '—'), 'neutral');
  html += badgeFicha(ROTULO_RFM[cli.rfm_segmento] || '—', 'neutral');
  html += `</div>`;

  // Resumo comercial (5 indicadores)
  html += `<table style="margin-bottom:10px;">`;
  html += `<thead><tr>`;
  html += `<th>Última compra</th>`;
  html += `<th class="num">Valor total</th>`;
  html += `<th class="num">Nº compras</th>`;
  html += `<th class="num">Ticket médio</th>`;
  html += `<th class="num">Média mensal</th>`;
  html += `</tr></thead><tbody><tr>`;
  html += `<td>${cli.ultimaCompra ? fmtDataBR(cli.ultimaCompra) : '—'}${dias != null ? ' (' + dias + 'd)' : ''}</td>`;
  html += `<td class="num">${fmtBRL(cli.valorTotal || 0)}</td>`;
  html += `<td class="num">${cli.numCompras || 0}</td>`;
  html += `<td class="num">${fmtBRL(ticketMedio)}</td>`;
  html += `<td class="num">${fmtBRL(cli.valorMedioMensal || 0)}</td>`;
  html += `</tr></tbody></table>`;

  // Linha de MoM ou Retomada
  if (linhaMom) html += `<p style="font-size:12px;margin:4px 0 14px;">${linhaMom.html}</p>`;

  // Últimos 5 meses (janela de calendário até o último mês com compra)
  html += `<h3>Últimos 5 meses</h3>`;
  if (mesesCalendario.length) {
    html += `<table><thead><tr><th>Mês</th><th class="num">Peças (un.)</th><th class="num">Faturamento</th></tr></thead><tbody>`;
    mesesCalendario.forEach(x => {
      const zero = x.valor === 0 && x.qtd === 0;
      const cor = zero ? 'color:#94a3b8;' : '';
      html += `<tr><td style="${cor}">${escapeHtml(fmtMes(x.mk))}</td><td class="num" style="${cor}">${fmtQtd(x.qtd)} un.</td><td class="num" style="${cor}">${fmtBRL(x.valor)}</td></tr>`;
    });
    html += `</tbody></table>`;
    html += `<p style="font-size:10px;color:#666;margin:-12px 0 16px;">* Peças (un.) = soma das quantidades de todos os itens comprados no mês. Meses sem compra aparecem zerados.</p>`;
  } else {
    html += `<p style="font-size:12px;color:#888;">Sem vendas registradas.</p>`;
  }

  // Top 5 produtos
  html += `<h3>Top 5 produtos</h3>`;
  if (topProd === null) {
    html += `<p style="font-size:12px;color:#dc2626;">Não foi possível carregar o Top 5 produtos agora (sem conexão).</p>`;
  } else if (topProd.length === 0) {
    html += `<p style="font-size:12px;color:#888;">Sem vendas de produtos.</p>`;
  } else {
    html += `<table><thead><tr><th>Código</th><th>Produto</th><th class="num">Peças (un.)</th><th class="num">Faturamento</th></tr></thead><tbody>`;
    topProd.forEach(p => {
      html += `<tr>`;
      html += `<td>${escapeHtml(p.codigo || '—')}</td>`;
      html += `<td>${escapeHtml(p.desc || '—')}</td>`;
      html += `<td class="num">${fmtQtd(p.qtd)} un.</td>`;
      html += `<td class="num">${fmtBRL(p.valor)}</td>`;
      html += `</tr>`;
    });
    html += `</tbody></table>`;
  }

  // Últimos 3 contatos
  const contatos = (ligacoesRecentes || []).slice(0, 3);
  html += `<h3>Últimos 3 contatos</h3>`;
  if (contatos.length) {
    html += `<table><thead><tr><th>Data</th><th>Status</th><th>Próximo contato</th><th>Observação</th></tr></thead><tbody>`;
    contatos.forEach(l => {
      html += `<tr>`;
      html += `<td>${fmtDataBR(l.data)}</td>`;
      html += `<td>${escapeHtml(fmtStatus(l.status))}</td>`;
      html += `<td>${l.proximo ? fmtDataBR(l.proximo) : '—'}</td>`;
      html += `<td>${escapeHtml(l.obs || '—')}</td>`;
      html += `</tr>`;
    });
    html += `</tbody></table>`;
  } else {
    html += `<p style="font-size:12px;color:#888;">Sem ligações registradas.</p>`;
  }

  imprimirHTML('Ficha — ' + cli.nome, sub, html);
}

// ------------------------------------------------------------
// Top 5 produtos (view agregada + paginação estável)
// ------------------------------------------------------------
async function buscarTopProdutos(clienteNorm) {
  const sb = session && session.sb;
  if (!sb) return null;

  const data = await fetchAllPaginadoCliente360(() =>
    sb
      .from('vendas_itens_produto_cliente_mom')
      .select('produto_codigo, produto_descricao, valor, qtd, periodo_ini, periodo_fim, vendedor_id, filial_id')
      .eq('cliente_norm', clienteNorm)
      .order('periodo_fim', { ascending: true })
      .order('periodo_ini', { ascending: true })
      .order('produto_codigo', { ascending: true })
      .order('vendedor_id', { ascending: true })
      .order('filial_id', { ascending: true })
  );

  if (!data || data.length === 0) return [];

  const mapa = {};
  data.forEach(r => {
    const k = r.produto_codigo || 'sem-codigo';
    if (!mapa[k]) mapa[k] = { codigo: r.produto_codigo, desc: r.produto_descricao, valor: 0, qtd: 0 };
    mapa[k].valor += Number(r.valor) || 0;
    mapa[k].qtd += Number(r.qtd) || 0;
    if (!mapa[k].desc && r.produto_descricao) mapa[k].desc = r.produto_descricao;
  });
  return Object.values(mapa).sort((a, b) => b.valor - a.valor).slice(0, 5);
}

async function carregarTopProdutos(clienteNorm) {
  const container = document.getElementById('c360-top-produtos');
  if (!container) return;
  container.innerHTML = '<div class="c360-vazia">Carregando…</div>';

  try {
    const top5 = await buscarTopProdutos(clienteNorm);
    if (top5 === null) { container.innerHTML = '<div class="c360-vazia">Sem conexão.</div>'; return; }
    if (top5.length === 0) { container.innerHTML = '<div class="c360-vazia">Sem vendas de produtos.</div>'; return; }

    container.innerHTML = top5.map(p => `
      <div class="c360-prod-item">
        <div class="c360-prod-desc">
          <strong>${escapeHtml(p.desc || p.codigo || '—')}</strong>
          <div class="c360-prod-sub">${escapeHtml(p.codigo || '')} · ${fmtQtd(p.qtd)} un.</div>
        </div>
        <div class="c360-prod-val">${fmtBRL(p.valor)}</div>
      </div>
    `).join('');
  } catch (e) {
    console.error('[Cliente360] top produtos:', e);
    container.innerHTML = '<div class="c360-vazia" style="color:#dc2626;">Erro ao carregar produtos.</div>';
  }
}

window._abrirCliente360 = abrirCliente360;