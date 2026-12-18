// ============================================================
// views/agenda.js — Fila de Trabalho (Lista + Modo Foco)
// ============================================================

import { state, ui, session } from '../state.js';
import { fmtBRL, escapeHtml, isoDate, diffDias, normalizarNomeCliente, toast } from '../utils.js';
import { filialNoEscopo, criarIndiceClientes, resolverClienteDaLigacao, chaveCliente, chaveLigacaoSemCliente, limparNomeLigacao, compararLigacoesRecentePrimeiro } from '../calc.js';
import { abrirWhatsAppCliente } from '../whatsapp.js';
import { abrirCliente360 } from './cliente360.js';
import { imprimirHTML } from './painel.js';

let focoFila = [];
let focoIndex = 0;
let modoFoco = false;

export function renderAgenda() {
  const btnLista = document.getElementById('btn-agenda-lista');
  const btnFoco = document.getElementById('btn-agenda-foco');
  const containerLista = document.getElementById('agenda-modo-lista');
  const containerFoco = document.getElementById('agenda-modo-foco');
  const btnImprimir = document.getElementById('btn-imprimir-agenda');

  if (!containerLista || !containerFoco) return;

  const selVend = document.getElementById('agenda-filtro-vendedor');
  if (selVend && selVend.options.length <= 1) {
    let opts = '<option value="">Todos vendedores</option>';
    state.vendedores.filter(v => v.ativo && (v.papel === 'vendedor' || v.papel === 'diretor')).forEach(v => {
      opts += `<option value="${v.id}">${escapeHtml(v.nome)}</option>`;
    });
    selVend.innerHTML = opts;
  }

  const fBusca = (document.getElementById('agenda-busca')?.value || '').toUpperCase();
  const fTipo = document.getElementById('agenda-filtro-tipo')?.value || 'todos';
  const fVend = ui.modoVendedor || selVend?.value || '';

  focoFila = gerarFila(fBusca, fTipo, fVend);
  focoIndex = 0;

  if (btnImprimir) {
    btnImprimir.onclick = () => {
      if (focoFila.length === 0) {
        toast('⚠ Nenhuma tarefa para imprimir com esses filtros.');
        return;
      }
      gerarImpressaoAgenda(focoFila, fTipo, fVend);
    };
  }

  btnLista.onclick = () => {
    modoFoco = false;
    btnLista.classList.add('active');
    btnFoco.classList.remove('active');
    containerLista.style.display = 'block';
    containerFoco.style.display = 'none';
    renderModoListaView();
  };

  btnFoco.onclick = () => {
    modoFoco = true;
    btnFoco.classList.add('active');
    btnLista.classList.remove('active');
    containerLista.style.display = 'none';
    containerFoco.style.display = 'block';
    renderModoFocoView();
  };

  if (modoFoco) {
    btnFoco.classList.add('active');
    btnLista.classList.remove('active');
    containerLista.style.display = 'none';
    containerFoco.style.display = 'block';
    renderModoFocoView();
  } else {
    btnLista.classList.add('active');
    btnFoco.classList.remove('active');
    containerLista.style.display = 'block';
    containerFoco.style.display = 'none';
    renderModoListaView();
  }
}

function gerarImpressaoAgenda(fila, fTipo, fVend) {
  let titulo = 'Lista de Trabalho';
  if (fTipo === 'recompra') titulo = 'Lista de Recompra Esperada';
  else if (fTipo === 'atrasados') titulo = 'Lista de Retornos Atrasados';
  else if (fTipo === 'hoje') titulo = 'Lista de Retornos para Hoje';
  else if (fTipo === 'reativar' || fTipo === 'sumido' || fTipo === 'lento') titulo = 'Lista de Reativação';

  let subVend = 'Todos os vendedores';
  if (fVend) {
    const v = state.vendedores.find(x => x.id === fVend);
    if (v) subVend = v.nome;
  }

  let html = '<table><thead><tr>';
  html += '<th>CLIENTE</th><th>CONTEXTO</th><th>VENDEDOR</th><th class="num">VALE/MÊS</th>';
  html += '</tr></thead><tbody>';

  fila.forEach(f => {
    const codTxt = f.codigo ? `[${f.codigo}] ` : '';
    const cidTxt = f.cidade ? `<br><small style="color:#666;">${f.cidade}</small>` : '';
    
    html += '<tr>';
    html += `<td><strong>${codTxt}${escapeHtml(f.cliente)}</strong>${cidTxt}</td>`;
    html += `<td>${escapeHtml(f.contexto)}</td>`;
    html += `<td>${escapeHtml(f.vendedor)}</td>`;
    html += `<td class="num">${fmtBRL(f.valor)}</td>`;
    html += '</tr>';
  });

  html += '</tbody></table>';

  imprimirHTML(titulo, `Filtro: ${subVend}`, html);
}

function renderModoListaView() {
  const tbody = document.getElementById('agenda-tbody');
  const kpisEl = document.getElementById('agenda-kpis');
  const countEl = document.getElementById('agenda-count');
  if (!tbody) return;

  const nAtrasados = focoFila.filter(f => f.tipo === 'atrasados').length;
  const nHoje = focoFila.filter(f => f.tipo === 'hoje').length;
  const nRecompra = focoFila.filter(f => f.tipo === 'recompra').length;
  const nReativar = focoFila.filter(f => f.tipo === 'reativar' || f.tipo === 'sumido' || f.tipo === 'lento').length;

  kpisEl.innerHTML = `
    <div class="kpi-card" style="border-left:3px solid var(--af-vermelho);"><div class="kpi-header">RETORNO ATRASADO</div><div class="kpi-value vermelho">${nAtrasados}</div></div>
    <div class="kpi-card" style="border-left:3px solid var(--af-amarelo);"><div class="kpi-header">RETORNO HOJE</div><div class="kpi-value">${nHoje}</div></div>
    <div class="kpi-card" style="border-left:3px solid var(--af-verde);"><div class="kpi-header">HORA DA RECOMPRA</div><div class="kpi-value verde">${nRecompra}</div></div>
    <div class="kpi-card" style="border-left:3px solid #888;"><div class="kpi-header">REATIVAR / SUMIDOS</div><div class="kpi-value">${nReativar}</div></div>
  `;

  if (countEl) countEl.textContent = focoFila.length + ' itens';

  if (focoFila.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#888;">Nenhuma tarefa encontrada.</td></tr>';
    return;
  }

  tbody.innerHTML = focoFila.map(f => {
    const tel = obterTelefoneCliente(f);
    let btnZap = '';
    
    let nomeVendedorZap = f.vendedor;
    if (session.vendedor && session.vendedor.papel !== 'diretor') {
       nomeVendedorZap = session.vendedor.nome;
    } else if (ui.modoVendedor) {
       const vModo = state.vendedores.find(x => x.id === ui.modoVendedor);
       if (vModo) nomeVendedorZap = vModo.nome;
    }

    if (tel) {
      btnZap = `<button class="btn btn-sm" style="background:#25D366; color:#fff; border-color:#25D366;" onclick="event.stopPropagation(); window._abrirWhatsApp('${tel}', '${escapeHtml(f.cliente)}', '${escapeHtml(nomeVendedorZap)}')">💬 Zap</button>`;
    } else {
      btnZap = `<button class="btn btn-sm" style="background:#e2e8f0; color:#94a3b8; border-color:#cbd5e1;" onclick="event.stopPropagation(); toast('⚠ Cliente sem telefone. Clique em Ligar para cadastrar.')">💬 Zap</button>`;
    }

    const codCidade = `<div style="font-size:11px; color:#888; margin-top:2px;">${f.codigo ? `[${f.codigo}] ` : ''}${f.cidade ? f.cidade : ''}</div>`;

    const id360 = f.clienteObj ? f.clienteObj.id : '';
    const btn360 = `<button class="btn btn-sm" title="${id360 ? 'Ver Cliente 360' : 'Cliente não encontrado no cadastro'}" style="background:${id360 ? '#F1F5F9' : '#e2e8f0'}; color:${id360 ? '#0F172A' : '#94a3b8'}; border-color:#CBD5E1;" data-agenda-360="${escapeHtml(String(id360))}">👁️</button>`;

    return `
      <tr>
        <td data-label="Tipo"><span class="badge ${f.tipoBadge}">${f.tipoLabel}</span></td>
        <td data-label="Cliente"><strong>${escapeHtml(f.cliente)}</strong>${codCidade}</td>
        <td data-label="Contexto" style="color:var(--af-t2); font-size:12px;">${escapeHtml(f.contexto)}</td>
        <td data-label="Vendedor">${escapeHtml(f.vendedor)}</td>
        <td class="num" data-label="Vale/Mês">${fmtBRL(f.valor)}</td>
        <td style="text-align:center;">
          <div style="display:flex; gap:6px; justify-content:center;">
            ${btn360}
            ${btnZap}
            <button class="btn-ligar" data-agenda-ligar="${f.id}">Ligar</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('[data-agenda-360]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-agenda-360'); // dataset não converte "-360" (hífen + número)
      if (!id) { toast('⚠ Cliente não encontrado no cadastro.'); return; }
      abrirCliente360(id);
    };
  });

  tbody.querySelectorAll('[data-agenda-ligar]').forEach(btn => {
    btn.onclick = () => {
      const itemId = btn.dataset.agendaLigar;
      const item = focoFila.find(x => x.id === itemId);
      if (!item || !window._abrirModalLigacao) return;
      
      const prefill = {
        empresa: item.clienteObj ? item.clienteObj.nome : item.cliente,
        codigo: item.codigo || '',
        cidade: item.cidade || '',
        estado: item.clienteObj ? (item.clienteObj.uf || 'PA') : 'PA',
        vendedor: item.vendedorId || ui.modoVendedor || '',
        telefone: obterTelefoneCliente(item) || ''
      };

      window._abrirModalLigacao(null, prefill); 
    };
  });
}

function renderModoFocoView() {
  const elTipo = document.getElementById('foco-tipo');
  const elNome = document.getElementById('foco-nome');
  const elCtx = document.getElementById('foco-contexto');
  const elVal = document.getElementById('foco-valor');
  const elProg = document.getElementById('foco-progresso');
  const btnPular = document.getElementById('btn-foco-pular');
  const btnLigar = document.getElementById('btn-foco-ligar');
  const btnWhats = document.getElementById('btn-foco-whats');
  const btn360 = document.getElementById('btn-foco-360');

  if (!elTipo) return;

  if (focoFila.length === 0) {
    elTipo.innerHTML = '';
    elNome.innerHTML = 'Fila Vazia!';
    elCtx.innerHTML = 'Nenhum cliente para contatar com esses filtros.';
    elVal.innerHTML = 'R$ 0,00';
    elProg.innerHTML = '0 de 0';
    btnPular.style.display = 'none';
    btnLigar.style.display = 'none';
    if (btnWhats) btnWhats.style.display = 'none';
    if (btn360) btn360.style.display = 'none';
    return;
  }

  if (focoIndex >= focoFila.length) {
    elTipo.innerHTML = '🎉 FIM DA FILA';
    elNome.innerHTML = 'Bom trabalho!';
    elCtx.innerHTML = 'Você concluiu todas as tarefas desta fila.';
    elVal.innerHTML = '—';
    elProg.innerHTML = focoFila.length + ' de ' + focoFila.length;
    btnPular.style.display = 'none';
    btnLigar.style.display = 'none';
    if (btnWhats) btnWhats.style.display = 'none';
    if (btn360) btn360.style.display = 'none';
    return;
  }

  const item = focoFila[focoIndex];
  const telefone = obterTelefoneCliente(item);
  
  let nomeVendedorZap = item.vendedor !== '—' ? item.vendedor : '';
  if (session.vendedor && session.vendedor.papel !== 'diretor') {
     nomeVendedorZap = session.vendedor.nome;
  } else if (ui.modoVendedor) {
     const vModo = state.vendedores.find(x => x.id === ui.modoVendedor);
     if (vModo) nomeVendedorZap = vModo.nome;
  }
  
  const codCidade = `<div style="font-size:14px; color:#888; margin-top:4px;">${item.codigo ? `[${item.codigo}] ` : ''}${item.cidade ? item.cidade : ''}</div>`;

  elTipo.innerHTML = `<span class="badge ${item.tipoBadge}">${item.tipoLabel}</span>`;
  elNome.innerHTML = escapeHtml(item.cliente) + codCidade;
  elCtx.innerHTML = escapeHtml(item.contexto) + '<br><strong>Resp: ' + escapeHtml(item.vendedor) + '</strong>';
  elVal.innerHTML = fmtBRL(item.valor);
  elProg.innerHTML = (focoIndex + 1) + ' de ' + focoFila.length;

  btnPular.style.display = 'block';
  btnLigar.style.display = 'block';

  if (btn360) {
    btn360.style.display = 'block';
    btn360.style.opacity = item.clienteObj ? '1' : '0.5';
    btn360.onclick = () => {
      if (!item.clienteObj) { toast('⚠ Cliente não encontrado no cadastro.', 3000); return; }
      abrirCliente360(item.clienteObj.id);
    };
  }

  btnPular.onclick = () => {
    focoIndex++;
    renderModoFocoView();
  };

  btnLigar.onclick = () => {
    if (!window._abrirModalLigacao) return;
    
    const prefill = {
      empresa: item.clienteObj ? item.clienteObj.nome : item.cliente,
      codigo: item.codigo || '',
      cidade: item.cidade || '',
      estado: item.clienteObj ? (item.clienteObj.uf || 'PA') : 'PA',
      vendedor: item.vendedorId || ui.modoVendedor || '',
      telefone: telefone || ''
    };

    const callbackAvancar = () => {
      focoIndex++;
      renderModoFocoView();
    };

    window._abrirModalLigacao(null, prefill, callbackAvancar); 
  };

  if (btnWhats) {
    if (telefone) {
      btnWhats.style.display = 'block';
      btnWhats.style.opacity = '1';
      btnWhats.innerHTML = '💬 WhatsApp';
      btnWhats.onclick = () => abrirWhatsAppCliente(telefone, item.cliente, nomeVendedorZap);
    } else {
      btnWhats.style.display = 'block';
      btnWhats.style.opacity = '0.5';
      btnWhats.innerHTML = '⚠ Sem Telefone';
      btnWhats.onclick = () => toast('⚠ Cliente sem telefone. Registre uma ligação primeiro.', 3000);
    }
  }
}

function obterTelefoneCliente(item) {
  // 1) Cadastro é a fonte oficial (atualizado automaticamente pela ligação)
  if (item.clienteObj && item.clienteObj.telefone) return item.clienteObj.telefone;
  const norm = normalizarNomeCliente(item.cliente);
  const cli = state.clientes.find(c => normalizarNomeCliente(c.nome) === norm);
  if (cli && cli.telefone) return cli.telefone;

  // 2) Fallback: ligação mais recente com telefone
  if (item.ligacaoId) {
    const lig = state.ligacoes.find(l => l.id === item.ligacaoId);
    if (lig && lig.telefone) return lig.telefone;
  }
  const ligs = state.ligacoes.filter(l => normalizarNomeCliente(l.empresa) === norm && l.telefone);
  if (ligs.length > 0) {
    ligs.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    return ligs[0].telefone;
  }

  return null;
}

// ============================================================
// A MÁGICA DO CRUZAMENTO ESTÁ AQUI
// ============================================================
function gerarFila(fBusca, fTipo, fVend) {
  const hj = isoDate(new Date());
  let fila = [];
  const vistos = {};

  let ligs = (state.ligacoes || []).filter(l => filialNoEscopo(l.filialId, ui.escopoAtual));
  
  const idx = criarIndiceClientes(state.clientes);
  ligs.sort(compararLigacoesRecentePrimeiro);

  ligs.forEach(l => {
    // Descobre o cliente ANTES de deduplicar. Antes a chave era montada com o texto cru da
    // ligação (código OU nome), então a ligação antiga (sem código / com número no nome) e a
    // nova (com código) viravam "clientes" diferentes e a antiga continuava na lista.
    const cli = resolverClienteDaLigacao(l, idx);
    const chave = cli ? chaveCliente(cli) : chaveLigacaoSemCliente(l);
    if (vistos[chave]) return;
    vistos[chave] = true;

    if (!l.proximo || l.status === 'venda' || l.status === 'sem_interesse') return;
    
    if (l.proximo <= hj) {
      const atrasado = l.proximo < hj;
      const v = state.vendedores.find(x => x.id === l.vendedor);
      
      const ncLimpo = limparNomeLigacao(l.empresa);

      // TRAVA: Se achou o cliente e ele comprou depois do agendamento, ignora.
      if (cli && cli.ultimaCompra && cli.ultimaCompra >= l.proximo) {
          return;
      }

      fila.push({
        id: 'lig_' + l.id,
        tipo: atrasado ? 'atrasados' : 'hoje',
        tipoLabel: atrasado ? 'Retorno Atrasado' : 'Retorno Hoje',
        tipoBadge: atrasado ? 'danger' : 'warn',
        cliente: cli ? cli.nome : ncLimpo, // Usa o nome limpo se não achar no banco
        codigo: cli ? (cli.codigo || l.codigo) : l.codigo, // Prioriza o código do banco real
        cidade: cli ? (cli.cidade || l.cidade) : l.cidade,
        contexto: atrasado ? `Agendado para ${l.proximo.split('-').reverse().join('/')} (${diffDias(l.proximo, hj)}d atrás)` : 'Agendado para hoje',
        vendedor: v ? v.nome : '—',
        vendedorId: l.vendedor,
        valor: cli ? (cli.valorMedioMensal || 0) : (l.valor || 0),
        clienteObj: cli,
        ligacaoId: l.id, 
        prioridade: atrasado ? 1 : 2
      });
    }
  });

  let clientes = state.clientes.filter(c => filialNoEscopo(c.filialId, ui.escopoAtual));

  clientes.forEach(c => {
    if (!c.ultimaCompra || !c.numCompras || c.numCompras < 2) return;
    if (c.valorMedioMensal < 100) return; 

    const chave = chaveCliente(c);
    if (vistos[chave]) return;
    vistos[chave] = true;

    const ciclo = Math.max(1, c.intervaloMedio || 30); 
    const dias = diffDias(c.ultimaCompra, hj);
    const fator = dias / ciclo; 
    const v = state.vendedores.find(x => x.id === c.vendedor);

    if (fator < 0.8) return; 
    if (dias <= 3) return; // Trava extra de recompra

    let tipo = 'recompra';
    let label = 'Recompra Esperada';
    let badge = 'neutral';
    let prioridade = 4;

    const toleranciaSumido = ciclo <= 10 ? 5 : 4; 
    const toleranciaReativar = ciclo <= 10 ? 3 : 2;

    if (dias >= 180) {
      tipo = 'lento'; label = 'Recuperação Lenta'; badge = 'danger'; prioridade = 5;
    } else if (fator >= toleranciaSumido) {
      tipo = 'sumido'; label = 'Sumido'; badge = 'danger'; prioridade = 3;
    } else if (fator >= toleranciaReativar) {
      tipo = 'reativar'; label = 'Reativar'; badge = 'danger'; prioridade = 3;
    }

    let contexto = `${dias} dias sem comprar · `;
    if (ciclo <= 7) contexto += `Ciclo semanal (${ciclo}d)`;
    else if (ciclo <= 15) contexto += `Ciclo quinzenal (${ciclo}d)`;
    else if (ciclo <= 45) contexto += `Ciclo mensal (${ciclo}d)`;
    else contexto += `Ciclo longo (${ciclo}d)`;

    fila.push({
      id: 'cli_' + c.id,
      tipo: tipo,
      tipoLabel: label,
      tipoBadge: badge,
      cliente: c.nome,
      codigo: c.codigo || '',
      cidade: c.cidade || '',
      contexto: contexto,
      vendedor: v ? v.nome : '—',
      vendedorId: c.vendedor,
      valor: c.valorMedioMensal || 0,
      clienteObj: c,
      prioridade
    });
  });

  const filaFiltrada = fila.filter(f => {
    if (fTipo !== 'todos' && f.tipo !== fTipo) return false;
    if (fVend && f.vendedorId !== fVend) return false;
    if (fBusca) {
      const alvo = (f.cliente + ' ' + (f.cidade || '') + ' ' + (f.codigo || '')).toUpperCase();
      if (!alvo.includes(fBusca)) return false;
    }
    return true;
  });

  filaFiltrada.sort((a, b) => {
    if (a.prioridade !== b.prioridade) return a.prioridade - b.prioridade;
    return b.valor - a.valor;
  });

  return filaFiltrada;
}