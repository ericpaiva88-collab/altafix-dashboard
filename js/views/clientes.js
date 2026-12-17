// ============================================================
// views/clientes.js — CRM Visual (Visão Global do Gestor)
// ============================================================

import { state, ui, session } from '../state.js';
import { fmtBRL, escapeHtml, diffDias, normalizarNomeCliente, abrirWhatsApp, isoDate, toast } from '../utils.js';
import { clientesNoEscopo } from '../calc.js';
import { imprimirHTML } from './painel.js';

let filtroAtivo = 'todos';
let sortCol = 'variacao'; 
let sortDir = 'asc';      

function limparParaBusca(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[.,;:\-()\/\\'`"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function renderClientes() {
  const kpisEl = document.getElementById('clientes-kpis');
  const tbody = document.getElementById('tbody-clientes');
  const countEl = document.getElementById('clientes-count');
  if (!tbody) return;

  const selVend = document.getElementById('filtro-cliente-vend');
  if (selVend && selVend.options.length <= 1) {
    let opts = '<option value="">Todos vendedores</option>';
    state.vendedores.filter(v => v.ativo && (v.papel === 'vendedor' || v.papel === 'diretor')).forEach(v => {
      opts += `<option value="${v.id}">${escapeHtml(v.nome)}</option>`;
    });
    selVend.innerHTML = opts;
  }

  const selCidade = document.getElementById('filtro-cliente-cidade');
  if (selCidade && selCidade.options.length <= 1) {
    let cidadesSet = new Set();
    const addCidade = (cid) => { if (cid && cid !== '_') cidadesSet.add(cid.trim()); };
    state.clientes.forEach(c => addCidade(c.cidade));
    (state.clientesImportacoes || []).forEach(ci => addCidade(ci.cidade));
    
    let opts = '<option value="">Todas cidades</option>';
    Array.from(cidadesSet).sort().forEach(cid => {
      opts += `<option value="${escapeHtml(cid)}">${escapeHtml(cid)}</option>`;
    });
    selCidade.innerHTML = opts;
  }

  document.querySelectorAll('[data-filtro]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filtro === filtroAtivo);
    btn.onclick = () => {
      filtroAtivo = btn.dataset.filtro;
      document.querySelectorAll('[data-filtro]').forEach(b => b.classList.toggle('active', b === btn));
      renderClientes();
    };
  });

  document.querySelectorAll('th[data-sort]').forEach(th => {
    th.onclick = () => {
      const col = th.dataset.sort;
      if (sortCol === col) { sortDir = sortDir === 'asc' ? 'desc' : 'asc'; } 
      else { sortCol = col; sortDir = ['nome', 'vendedor', 'cidade'].includes(col) ? 'asc' : 'desc'; }
      renderClientes();
    };
  });

  const fBusca = document.getElementById('filtro-cliente-busca')?.value || '';
  const fBuscaLimpa = limparParaBusca(fBusca); 
  const fVend = selVend?.value || ''; 
  const fCidade = selCidade?.value || ''; 
  const hj = isoDate(new Date());

  const mesAtual = hj.slice(0, 7);
  const dAnt = new Date(); dAnt.setMonth(dAnt.getMonth() - 1);
  const mesAnt = dAnt.getFullYear() + '-' + String(dAnt.getMonth() + 1).padStart(2, '0');

  const mapaAtual = {};
  const mapaAnt = {};
  const infoExtra = {};

  (state.clientesImportacoes || []).forEach(ci => {
    if (!ci.periodoIni) return;
    const mes = ci.periodoIni.slice(0, 7);
    const norm = ci.clienteNorm;
    if (mes === mesAtual) mapaAtual[norm] = (mapaAtual[norm] || 0) + (ci.valor || 0);
    if (mes === mesAnt) mapaAnt[norm] = (mapaAnt[norm] || 0) + (ci.valor || 0);
    if (ci.cidade || ci.codigo) infoExtra[norm] = { cidade: ci.cidade, codigo: ci.codigo };
  });

  let clientes = clientesNoEscopo(ui.escopoAtual);
  
  const clientesComVar = clientes.map(c => {
    const norm = normalizarNomeCliente(c.nome);
    const vAt = mapaAtual[norm] || 0;
    const vAnt = mapaAnt[norm] || 0;
    const delta = vAt - vAnt;
    
    const diasSemComprar = c.ultimaCompra ? diffDias(c.ultimaCompra, hj) : 9999;
    const vendedorObj = state.vendedores.find(x => x.id === c.vendedor);
    const nomeVendedor = vendedorObj ? vendedorObj.nome : '—';

    let statusMom = 'neutro';
    if (vAt > 0 && vAnt === 0) statusMom = 'novo';
    else if (vAt === 0 && vAnt > 0) statusMom = 'perdido';
    else if (delta > 0) statusMom = 'crescimento';
    else if (delta < 0) statusMom = 'queda';

    const extra = infoExtra[norm] || {};
    const cidadeFinal = (c.cidade && c.cidade !== '_') ? c.cidade : (extra.cidade || '');

    return { 
      ...c, cidade: cidadeFinal, codigo: c.codigo || extra.codigo,
      vAt, vAnt, delta, diasSemComprar, statusMom, nomeVendedor 
    };
  });

  const ativos = clientesComVar.filter(c => c.diasSemComprar < 30);
  const emQueda = clientesComVar.filter(c => c.statusMom === 'queda' || c.statusMom === 'perdido');
  const emRisco = clientesComVar.filter(c => c.diasSemComprar >= 30 && c.diasSemComprar < 180);
  
  const valorQueda = emQueda.reduce((s, c) => s + Math.abs(c.delta), 0);
  const valorRisco = emRisco.reduce((s, c) => s + (c.valorMedioMensal || 0), 0);

  kpisEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-header">CARTEIRA</div>
      <div class="kpi-value">${clientesComVar.length}</div>
      <div class="kpi-hint">${ativos.length} ativos este mês</div>
    </div>
    <div class="kpi-card" style="border-left:3px solid var(--af-vermelho);">
      <div class="kpi-header">EM QUEDA NO MÊS</div>
      <div class="kpi-value" style="color:var(--af-vermelho)">${emQueda.length}</div>
      <div class="kpi-hint">${fmtBRL(valorQueda)} perdidos/ reduzidos</div>
    </div>
    <div class="kpi-card" style="border-left:3px solid var(--af-amarelo);">
      <div class="kpi-header">EM RISCO (30-180D)</div>
      <div class="kpi-value" style="color:var(--af-amarelo)">${emRisco.length}</div>
      <div class="kpi-hint">${fmtBRL(valorRisco)}/mês em jogo</div>
    </div>
  `;

  const filtrados = clientesComVar.filter(c => {
    if (fVend && c.vendedor !== fVend) return false;
    if (fCidade && limparParaBusca(c.cidade) !== limparParaBusca(fCidade)) return false;
    if (fBuscaLimpa) {
      const alvo = limparParaBusca((c.nome || '') + ' ' + (c.cidade || '') + ' ' + (c.codigo || '') + ' ' + (c.cnpj || ''));
      if (!alvo.includes(fBuscaLimpa)) return false;
    }
    if (filtroAtivo === 'queda') return c.statusMom === 'queda' || c.statusMom === 'perdido';
    if (filtroAtivo === 'crescimento') return c.statusMom === 'crescimento' || c.statusMom === 'novo';
    if (filtroAtivo === 'risco') return c.diasSemComprar >= 30 && c.diasSemComprar < 180;
    return true; 
  });

  filtrados.sort((a, b) => {
    let valA = a[sortCol];
    let valB = b[sortCol];
    if (sortCol === 'vendedor') { valA = a.nomeVendedor; valB = b.nomeVendedor; }
    if (sortCol === 'faturamento') { valA = a.vAt; valB = b.vAt; }
    if (sortCol === 'variacao') { valA = a.delta; valB = b.delta; }
    if (sortCol === 'cidade') { valA = a.cidade || ''; valB = b.cidade || ''; }
    if (valA == null) valA = '';
    if (valB == null) valB = '';
    if (typeof valA === 'string' && typeof valB === 'string') return sortDir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    return sortDir === 'asc' ? valA - valB : valB - valA;
  });

  document.querySelectorAll('.sort-icon').forEach(el => el.textContent = '');
  const iconEl = document.getElementById('icon-' + sortCol);
  if (iconEl) iconEl.textContent = sortDir === 'asc' ? ' ▲' : ' ▼';

  if (countEl) countEl.textContent = filtrados.length + ' clientes';

  const btnImprimir = document.getElementById('btn-imprimir-clientes');
  if (btnImprimir) {
    btnImprimir.onclick = () => {
      if (filtrados.length === 0) return toast('⚠ Nenhum cliente para imprimir.');
      gerarImpressaoClientes(filtrados, fVend, fCidade, fBusca, filtroAtivo);
    };
  }

  if (filtrados.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#888;">Nenhum cliente encontrado com esses filtros.</td></tr>';
    return;
  }

  tbody.innerHTML = filtrados.slice(0, 200).map(c => {
    const v = state.vendedores.find(x => x.id === c.vendedor);
    
    const fatTxt = c.vAt > 0 ? `<strong>${fmtBRL(c.vAt)}</strong>` : `<span style="color:#888;">R$ 0,00</span>`;

    let varBadge = '<span class="badge neutral">—</span>';
    if (c.statusMom === 'novo') varBadge = '<span class="badge" style="background:#E0E7FF; color:#3730A3;">✨ NOVO</span>';
    else if (c.statusMom === 'perdido') varBadge = `<span style="color:var(--af-vermelho); font-weight:600; font-size:12px;">▼ Saiu (-${fmtBRL(c.vAnt)})</span>`;
    else if (c.statusMom === 'crescimento') varBadge = `<span style="color:var(--af-verde); font-weight:600; font-size:12px;">▲ +${fmtBRL(c.delta)}</span>`;
    else if (c.statusMom === 'queda') varBadge = `<span style="color:var(--af-vermelho); font-weight:600; font-size:12px;">▼ -${fmtBRL(Math.abs(c.delta))}</span>`;

    let tel = obterTelefoneCliente(c.nome);
    
    // LÓGICA DEFINITIVA DO WHATSAPP
    let nomeVendedorZap = '';
    if (session.vendedor && session.vendedor.papel !== 'diretor') {
       nomeVendedorZap = session.vendedor.nome;
    } else if (ui.modoVendedor) {
       const vModo = state.vendedores.find(x => x.id === ui.modoVendedor);
       if (vModo) nomeVendedorZap = vModo.nome;
    } else {
       nomeVendedorZap = v ? v.nome : '';
    }

    let btnZap = `<button class="btn btn-sm" style="background:${tel ? '#25D366' : '#e2e8f0'};color:${tel ? '#fff' : '#94a3b8'};border-color:${tel ? '#25D366' : '#cbd5e1'};" onclick="event.stopPropagation(); ${tel ? `window._abrirWhatsApp('${tel}', '${escapeHtml(c.nome)}', '${escapeHtml(nomeVendedorZap)}')` : `toast('⚠ Cliente sem telefone.')`}">💬</button>`;
    
    let btnLigar = `<button class="btn btn-sm" style="background:var(--af-preto); color:#fff; border-color:var(--af-preto);" onclick="event.stopPropagation(); window._agendarCliente('${escapeHtml(c.nome)}', '${c.codigo || ''}', '${escapeHtml(c.cidade || '')}', '${c.uf || 'PA'}', '${tel || ''}', '${c.vendedor || ''}')">📞</button>`;

    let btnVer = `<button class="btn btn-sm" title="Ver Cliente 360" style="background:#F1F5F9; color:#0F172A; border-color:#CBD5E1;" onclick="event.stopPropagation(); window._abrirCliente360 && window._abrirCliente360('${c.id}')">👁️</button>`;

    const ultimaTxt = c.ultimaCompra ? c.ultimaCompra.split('-').reverse().join('/') : '—';
    const diasTxt = c.diasSemComprar < 9999 ? `(${c.diasSemComprar}d)` : '';
    const codTxt = c.codigo ? `[${c.codigo}] ` : '';
    const cidTxt = c.cidade ? `<br><span style="font-size:11px; color:#888;">${escapeHtml(c.cidade)}</span>` : '';

    return `
      <tr>
        <td><strong>${codTxt}${escapeHtml(c.nome)}</strong>${cidTxt}</td>
        <td>${v ? escapeHtml(v.nome) : '—'}</td>
        <td style="color:var(--af-t2); font-size:12px;">${ultimaTxt} <span style="color:var(--af-t3);">${diasTxt}</span></td>
        <td class="num">${fatTxt}</td>
        <td class="num">${varBadge}</td>
        <td style="text-align:center;">
          <div style="display:flex; gap:4px; justify-content:center;">
            ${btnVer}
            ${btnZap}
            ${btnLigar}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

window._agendarCliente = function(nome, codigo, cidade, uf, telefone, vendedorId) {
  if (!window._abrirModalLigacao) return;
  
  const prefill = {
    empresa: nome,
    codigo: codigo,
    cidade: cidade,
    estado: uf,
    vendedor: vendedorId || ui.modoVendedor || '',
    telefone: telefone || ''
  };
  
  window._abrirModalLigacao(null, prefill);
};

function gerarImpressaoClientes(lista, fVend, fCidade, fBusca, filtroAtivo) {
  let subTitulo = '';
  if (fVend) {
    const v = state.vendedores.find(x => x.id === fVend);
    if (v) subTitulo += `Vendedor: ${v.nome} | `;
  }
  if (fCidade) subTitulo += `Cidade: ${fCidade} | `;
  if (filtroAtivo !== 'todos') {
    const labelFiltro = filtroAtivo === 'queda' ? 'Em Queda' : filtroAtivo === 'crescimento' ? 'Em Crescimento' : 'Em Risco';
    subTitulo += `Filtro: ${labelFiltro} | `;
  }
  if (fBusca) subTitulo += `Busca: "${fBusca}" | `;
  subTitulo = subTitulo.slice(0, -3); 

  let html = '<table><thead><tr>';
  html += '<th>CLIENTE</th><th>VENDEDOR</th><th>ÚLTIMA COMPRA</th><th class="num">FATURAMENTO MÊS</th><th class="num">VARIAÇÃO</th>';
  html += '</tr></thead><tbody>';

  lista.forEach(c => {
    const v = state.vendedores.find(x => x.id === c.vendedor);
    const fatTxt = c.vAt > 0 ? fmtBRL(c.vAt) : 'R$ 0,00';
    
    let varBadge = '—';
    let corVar = '#333';
    if (c.statusMom === 'novo') { varBadge = 'NOVO'; corVar = '#3730A3'; }
    else if (c.statusMom === 'perdido') { varBadge = `▼ Saiu (-${fmtBRL(c.vAnt)})`; corVar = '#DC2626'; }
    else if (c.statusMom === 'crescimento') { varBadge = `▲ +${fmtBRL(c.delta)}`; corVar = '#16A34A'; }
    else if (c.statusMom === 'queda') { varBadge = `▼ -${fmtBRL(Math.abs(c.delta))}`; corVar = '#DC2626'; }

    const ultimaTxt = c.ultimaCompra ? c.ultimaCompra.split('-').reverse().join('/') : '—';
    const diasTxt = c.diasSemComprar < 9999 ? `(${c.diasSemComprar}d)` : '';
    const codTxt = c.codigo ? `[${c.codigo}] ` : '';
    const cidTxt = c.cidade ? `<br><small style="color:#666;">${c.cidade}</small>` : '';

    html += '<tr>';
    html += `<td><strong>${codTxt}${escapeHtml(c.nome)}</strong>${cidTxt}</td>`;
    html += `<td>${v ? escapeHtml(v.nome) : '—'}</td>`;
    html += `<td>${ultimaTxt} ${diasTxt}</td>`;
    html += `<td class="num">${fatTxt}</td>`;
    html += `<td class="num" style="color:${corVar}; font-weight:bold;">${varBadge}</td>`;
    html += '</tr>';
  });

  html += '</tbody></table>';
  imprimirHTML('Carteira de Clientes', subTitulo, html);
}

function obterTelefoneCliente(nomeCliente) {
  const norm = normalizarNomeCliente(nomeCliente);
  // 1) Cadastro (fonte oficial)
  const cli = state.clientes.find(c => normalizarNomeCliente(c.nome) === norm);
  if (cli && cli.telefone) return cli.telefone;
  // 2) Fallback: ligação mais recente com telefone
  const ligs = state.ligacoes.filter(l => normalizarNomeCliente(l.empresa) === norm && l.telefone);
  if (ligs.length > 0) {
    ligs.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    return ligs[0].telefone;
  }
  return null;
}