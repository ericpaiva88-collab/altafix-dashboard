// ============================================================
// views/clientes.js — CRM Visual (Visão Global do Gestor)
// ============================================================

import { state, ui, session } from '../state.js';
import { fmtBRL, escapeHtml, diffDias, normalizarNomeCliente, abrirWhatsApp, isoDate, toast } from '../utils.js';
import { clientesNoEscopo, filialNoEscopo } from '../calc.js';
import { contextoCarteira, restringirCarteira, idCarteira, chaveHistoricoCliente, mesesCarteira, cidadeCarteira } from '../clientes-carteira.js';
import { imprimirHTML } from './painel.js';

let filtroAtivo = 'todos';
let sortCol = 'variacao'; 
let sortDir = 'asc';
let ultimoContexto = null;      

function limparParaBusca(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[.,;:\-()\/\\'`"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mensagemCarteira(titulo, mensagem) {
  const kpis = document.getElementById('clientes-kpis');
  const corpo = document.getElementById('tbody-clientes');
  const contagem = document.getElementById('clientes-count');
  const imprimir = document.getElementById('btn-imprimir-clientes');
  if (kpis) kpis.innerHTML = '<div class="kpi-card"><div class="kpi-header">CARTEIRA</div><div class="kpi-value">—</div><div class="kpi-hint">' + escapeHtml(titulo) + '</div></div>';
  if (contagem) contagem.textContent = titulo;
  if (corpo) corpo.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:32px;color:#64748b;">' + escapeHtml(mensagem) + '</td></tr>';
  if (imprimir) imprimir.onclick = () => toast('⚠ A carteira ainda não está disponível.');
}

export function renderClientes() {
  try {
    renderClientesInterno();
  } catch (erro) {
    console.error('[Clientes] Falha ao renderizar carteira:', erro);
    mensagemCarteira('Falha ao exibir a carteira', 'Não foi possível exibir os clientes. Atualize a página e, se continuar, informe o suporte com o erro do console.');
  }
}

function renderClientesInterno() {
  const kpisEl = document.getElementById('clientes-kpis');
  const tbody = document.getElementById('tbody-clientes');
  const countEl = document.getElementById('clientes-count');
  if (!tbody || !kpisEl) return;

  const contexto = contextoCarteira(session.vendedor, ui.modoVendedor);
  if (contexto.bloqueado) {
    mensagemCarteira('Perfil não identificado', 'Não foi possível identificar o vendedor do seu login. Entre novamente.');
    return;
  }
  const carga = state._cargaCarteira || {};
  if (carga.clientes === 'erro') {
    mensagemCarteira('Falha na consulta', 'Não foi possível consultar a carteira no servidor. Atualize a página. Se persistir, confirme as permissões do seu perfil.');
    return;
  }
  if (carga.clientes === 'pendente') {
    mensagemCarteira('Carregando carteira', 'Aguarde o carregamento dos clientes.');
    return;
  }
  const historicoOk = carga.historico === 'ok';
  const histAviso = carga.historico === 'erro' ? 'Histórico indisponível' : 'Carregando histórico';
  const selVend = document.getElementById('filtro-cliente-vend');
  const selCidade = document.getElementById('filtro-cliente-cidade');
  const busca = document.getElementById('filtro-cliente-busca');
  const chaveContexto = JSON.stringify([ui.escopoAtual, contexto.vendedorId, contexto.fixo]);
  if (ultimoContexto !== null && ultimoContexto !== chaveContexto) {
    // Elimina filtros antigos que poderiam zerar a lista do novo vendedor.
    filtroAtivo = 'todos';
    if (busca) busca.value = '';
    if (selVend) selVend.value = '';
    if (selCidade) selCidade.value = '';
  }
  ultimoContexto = chaveContexto;

  const baseFilial = clientesNoEscopo(ui.escopoAtual);
  if (selVend) {
    const anterior = idCarteira(selVend.value);
    const vendedores = (state.vendedores || []).filter(v => v && v.ativo &&
      (v.papel === 'vendedor' || v.papel === 'diretor') &&
      filialNoEscopo(v.filialId, ui.escopoAtual));
    if (contexto.fixo) {
      const perfil = (state.vendedores || []).find(v => idCarteira(v.id) === contexto.vendedorId)
        || (idCarteira(session.vendedor?.id) === contexto.vendedorId ? session.vendedor : null);
      selVend.innerHTML = '<option value="' + escapeHtml(contexto.vendedorId) + '">' +
        escapeHtml(perfil?.nome || 'Vendedor selecionado') + '</option>';
      selVend.value = contexto.vendedorId;
      selVend.disabled = true;
    } else {
      selVend.innerHTML = '<option value="">Todos vendedores</option>' + vendedores.map(v =>
        '<option value="' + escapeHtml(idCarteira(v.id)) + '">' + escapeHtml(v.nome) + '</option>').join('');
      selVend.value = vendedores.some(v => idCarteira(v.id) === anterior) ? anterior : '';
      selVend.disabled = false;
    }
  }
  const fVend = contexto.vendedorId || idCarteira(selVend?.value);
  const clientes = restringirCarteira(baseFilial, contexto, fVend);

  // O histórico usa filial + nome normalizado para não cruzar homônimos de lojas diferentes.
  const mapaAtual = new Map(), mapaAnt = new Map(), infoExtra = new Map();
  const { atual: mesAtual, anterior: mesAnt } = mesesCarteira();
  (state.clientesImportacoes || []).forEach(ci => {
    if (!ci || !ci.periodoIni || !ci.clienteNorm) return;
    const mes = String(ci.periodoIni).slice(0, 7);
    const chave = chaveHistoricoCliente(ci.filialId, normalizarNomeCliente(ci.clienteNorm));
    const valor = Number(ci.valor) || 0;
    if (mes === mesAtual) mapaAtual.set(chave, (mapaAtual.get(chave) || 0) + valor);
    if (mes === mesAnt) mapaAnt.set(chave, (mapaAnt.get(chave) || 0) + valor);
    if (ci.cidade || ci.codigo) infoExtra.set(chave, { cidade: cidadeCarteira(ci.cidade), codigo: ci.codigo });
  });
  if (selCidade) {
    const anterior = cidadeCarteira(selCidade.value);
    const cidades = new Set();
    clientes.forEach(c => {
      const chave = chaveHistoricoCliente(c.filialId, normalizarNomeCliente(c.nome));
      const cidade = cidadeCarteira(c.cidade) || infoExtra.get(chave)?.cidade || '';
      if (cidade) cidades.add(cidade);
    });
    selCidade.innerHTML = '<option value="">Todas cidades</option>' + [...cidades].sort().map(cid =>
      '<option value="' + escapeHtml(cid) + '">' + escapeHtml(cid) + '</option>').join('');
    selCidade.value = cidades.has(anterior) ? anterior : '';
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

  const fBusca = busca?.value || '';
  const fBuscaLimpa = limparParaBusca(fBusca);
  const fCidade = selCidade?.value || '';
  const hj = isoDate(new Date());

  const clientesComVar = clientes.map(c => {
    const chave = chaveHistoricoCliente(c.filialId, normalizarNomeCliente(c.nome));
    const vAt = mapaAtual.get(chave) || 0;
    const vAnt = mapaAnt.get(chave) || 0;
    const delta = vAt - vAnt;
    
    const dias = c.ultimaCompra ? diffDias(String(c.ultimaCompra).slice(0,10), hj) : NaN;
    const diasSemComprar = Number.isFinite(dias) ? dias : 9999;
    const vendedorObj = state.vendedores.find(x => idCarteira(x.id) === idCarteira(c.vendedor));
    const nomeVendedor = vendedorObj ? vendedorObj.nome : '—';

    let statusMom = 'neutro';
    if (!historicoOk) statusMom = 'neutro';
    else if (vAt > 0 && vAnt === 0) statusMom = 'novo';
    else if (vAt === 0 && vAnt > 0) statusMom = 'perdido';
    else if (delta > 0) statusMom = 'crescimento';
    else if (delta < 0) statusMom = 'queda';

    const extra = infoExtra.get(chave) || {};
    const cidadeFinal = cidadeCarteira(c.cidade) || extra.cidade || '';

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
      <div class="kpi-value" style="color:var(--af-vermelho)">${historicoOk ? emQueda.length : '—'}</div>
      <div class="kpi-hint">${historicoOk ? fmtBRL(valorQueda) + ' perdidos/ reduzidos' : histAviso}</div>
    </div>
    <div class="kpi-card" style="border-left:3px solid var(--af-amarelo);">
      <div class="kpi-header">EM RISCO (30-180D)</div>
      <div class="kpi-value" style="color:var(--af-amarelo)">${emRisco.length}</div>
      <div class="kpi-hint">${fmtBRL(valorRisco)}/mês em jogo</div>
    </div>
  `;

  const filtrados = clientesComVar.filter(c => {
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

  if (countEl) countEl.textContent = filtrados.length + ' clientes' + (historicoOk ? '' : ' · ' + histAviso);

  const btnImprimir = document.getElementById('btn-imprimir-clientes');
  if (btnImprimir) {
    btnImprimir.onclick = () => {
      if (filtrados.length === 0) return toast('⚠ Nenhum cliente para imprimir.');
      gerarImpressaoClientes(filtrados, fVend, fCidade, fBusca, filtroAtivo, historicoOk);
    };
  }

  if (filtrados.length === 0) {
    const mensagem = clientesComVar.length === 0
      ? 'Nenhum cliente retornado para esta carteira. Confira o vínculo dos clientes ao vendedor e as permissões de leitura.'
      : (!historicoOk && ['queda', 'crescimento'].includes(filtroAtivo)
        ? histAviso + '. Selecione Todos para ver a carteira.'
        : 'Nenhum cliente encontrado com esses filtros.');
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#888;">' + escapeHtml(mensagem) + '</td></tr>';
    return;
  }

  tbody.innerHTML = filtrados.slice(0, 200).map(c => {
    const v = state.vendedores.find(x => idCarteira(x.id) === idCarteira(c.vendedor));
    
    const fatTxt = !historicoOk ? '—' : c.vAt > 0 ? `<strong>${fmtBRL(c.vAt)}</strong>` : `<span style="color:#888;">R$ 0,00</span>`;

    let varBadge = '<span class="badge neutral">—</span>';
    if (c.statusMom === 'novo') varBadge = '<span class="badge" style="background:#E0E7FF; color:#3730A3;">✨ NOVO</span>';
    else if (c.statusMom === 'perdido') varBadge = `<span style="color:var(--af-vermelho); font-weight:600; font-size:12px;">▼ Saiu (-${fmtBRL(c.vAnt)})</span>`;
    else if (c.statusMom === 'crescimento') varBadge = `<span style="color:var(--af-verde); font-weight:600; font-size:12px;">▲ +${fmtBRL(c.delta)}</span>`;
    else if (c.statusMom === 'queda') varBadge = `<span style="color:var(--af-vermelho); font-weight:600; font-size:12px;">▼ -${fmtBRL(Math.abs(c.delta))}</span>`;

    let tel = obterTelefoneCliente(c);
    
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

    const ultimaTxt = c.ultimaCompra ? String(c.ultimaCompra).slice(0,10).split('-').reverse().join('/') : '—';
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

function gerarImpressaoClientes(lista, fVend, fCidade, fBusca, filtroAtivo, historicoOk) {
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
    const v = state.vendedores.find(x => idCarteira(x.id) === idCarteira(c.vendedor));
    const fatTxt = !historicoOk ? '—' : c.vAt > 0 ? fmtBRL(c.vAt) : 'R$ 0,00';
    
    let varBadge = '—';
    let corVar = '#333';
    if (c.statusMom === 'novo') { varBadge = 'NOVO'; corVar = '#3730A3'; }
    else if (c.statusMom === 'perdido') { varBadge = `▼ Saiu (-${fmtBRL(c.vAnt)})`; corVar = '#DC2626'; }
    else if (c.statusMom === 'crescimento') { varBadge = `▲ +${fmtBRL(c.delta)}`; corVar = '#16A34A'; }
    else if (c.statusMom === 'queda') { varBadge = `▼ -${fmtBRL(Math.abs(c.delta))}`; corVar = '#DC2626'; }

    const ultimaTxt = c.ultimaCompra ? String(c.ultimaCompra).slice(0,10).split('-').reverse().join('/') : '—';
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

function obterTelefoneCliente(cliente) {
  // Não recuperar contatos de outra filial ou carteira por coincidência de nome.
  if (cliente.telefone) return cliente.telefone;
  const norm = normalizarNomeCliente(cliente.nome);
  const ligs = (state.ligacoes || []).filter(l => l &&
    normalizarNomeCliente(l.empresa) === norm && l.telefone &&
    idCarteira(l.filialId) === idCarteira(cliente.filialId) &&
    idCarteira(l.vendedor) === idCarteira(cliente.vendedor));
  ligs.sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
  return ligs[0]?.telefone || null;
}
