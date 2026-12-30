// ============================================================
// supabase.js — Comunicação com o backend Supabase
// ============================================================

import { state, session, basesPreview } from './state.js';
import { normalizarNomeCliente, diffDias, isoDate } from './utils.js';

const SUPABASE_URL = 'https://yrrazohgaopcudgmvxkv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_3CiOUhLIPV9Ze3gCHfvzOg_4AMGiZeb';

export function sbInit() {
  if (typeof supabase === 'undefined') return false;
  session.sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return true;
}

export async function sbLogin(email, senha) {
  if (!session.sb) return { erro: 'Supabase nao inicializado' };
  const r = await session.sb.auth.signInWithPassword({ email, password: senha });
  if (r.error) return { erro: r.error.message };
  await sbCarregarPerfil();
  return { ok: true };
}

export async function sbLogout() {
  if (!session.sb) return;
  await session.sb.auth.signOut();
  session.user = null;
  session.vendedor = null;
  session.pronto = false;
}

export async function sbCarregarPerfil() {
  const r = await session.sb.auth.getUser();
  if (r.error || !r.data.user) {
    session.user = null;
    session.vendedor = null;
    return false;
  }
  session.user = { id: r.data.user.id, email: r.data.user.email };

  const v = await session.sb.from('vendedores').select('*').eq('user_id', session.user.id).maybeSingle();
  if (v.data) {
    session.vendedor = v.data;
    session.pronto = true;
    return true;
  }

  if (session.user.email) {
    const v2 = await session.sb.from('vendedores').select('*').eq('email', session.user.email).maybeSingle();
    if (v2.data) {
      session.vendedor = v2.data;
      await session.sb.from('vendedores').update({ user_id: session.user.id }).eq('id', session.vendedor.id);
      session.pronto = true;
      return true;
    }
  }

  session.vendedor = null;
  session.pronto = false;
  return false;
}

export async function sbSessaoAtual() {
  if (!session.sb) return null;
  const r = await session.sb.auth.getSession();
  return r.data.session;
}

// ============================================================
// PAGINAÇÃO E FETCH (com ordenação multi-coluna)
// ============================================================

function aplicarOrder(q, orderSpec) {
  if (!orderSpec) return q;
  const lista = Array.isArray(orderSpec) ? orderSpec : [orderSpec];
  let query = q;
  lista.forEach(o => {
    if (o && o.column) query = query.order(o.column, o.options || {});
  });
  return query;
}

export async function sbFetchAll(table, opts) {
  opts = opts || {};
  const pageSize = 1000;

  try {
    let q0 = session.sb
      .from(table)
      .select(opts.select || '*', { count: 'exact' })
      .range(0, pageSize - 1);

    q0 = aplicarOrder(q0, opts.order);
    if (opts.eq) Object.keys(opts.eq).forEach(k => { q0 = q0.eq(k, opts.eq[k]); });

    const r0 = await q0;
    if (r0.error) throw new Error(table + ': ' + r0.error.message);
    if (!r0.data || r0.data.length === 0) return { data: [], error: null };

    const total = r0.count != null ? r0.count : r0.data.length;

    if (r0.data.length < pageSize || total <= pageSize) {
      return { data: r0.data, error: null };
    }

    const numPaginas = Math.ceil(total / pageSize);
    const promessas = [];
    for (let i = 1; i < numPaginas; i++) {
      let q = session.sb
        .from(table)
        .select(opts.select || '*')
        .range(i * pageSize, (i + 1) * pageSize - 1);
      q = aplicarOrder(q, opts.order);
      if (opts.eq) Object.keys(opts.eq).forEach(k => { q = q.eq(k, opts.eq[k]); });
      promessas.push(q);
    }

    const resultados = await Promise.all(promessas);
    let all = r0.data.slice();
    resultados.forEach(r => {
      if (r.error) throw new Error(table + ': ' + r.error.message);
      if (r.data) all = all.concat(r.data);
    });

    return { data: all, error: null };
  } catch (e) {
    return { data: [], error: e.message };
  }
}

// ============================================================
// CARREGAR TUDO
// ============================================================

export async function sbCarregarTudo(lite = false) {
  const out = {
    filiais: [], grupos: [], vendedores: [], clientes: [], produtos: [],
    lancamentos: [], comparativo: [], cidades: [], metas: [],
    produtosMes: [], vendasItens: [], ligacoes: [], ligacoesVendas: [],
    clientesImportacoes: [], notas1a1: [], planosAcao: [],
    acoesTratadas: {}, config: {}, osMom: [], _falhas: []
  };

  const promessas = [];

  promessas.push(['filiais',            sbFetchAll('filiais', { order: [{ column: 'nome' }, { column: 'id' }] })]);
  promessas.push(['grupos',             sbFetchAll('grupos', { order: [{ column: 'nome' }, { column: 'id' }] })]);
  promessas.push(['vendedores',         sbFetchAll('vendedores', { order: [{ column: 'nome' }, { column: 'id' }] })]);
  promessas.push(['clientes',           sbFetchAll('clientes', { order: [{ column: 'nome' }, { column: 'id' }] })]);
  promessas.push(['lancamentos',        sbFetchAll('lancamentos', { order: [{ column: 'data', options: { ascending: false } }, { column: 'id' }] })]);
  promessas.push(['metas',              sbFetchAll('metas', { order: [{ column: 'id' }] })]);
  promessas.push(['config',             sbFetchAll('config', { order: [{ column: 'chave' }] })]);
  promessas.push(['ligacoes',           sbFetchAll('ligacoes', { order: [{ column: 'id' }] })]);
  promessas.push(['notas_1a1',          sbFetchAll('notas_1a1', { order: [{ column: 'id' }] })]);
  promessas.push(['planos_acao',        sbFetchAll('planos_acao', { order: [{ column: 'id' }] })]);
  promessas.push(['os_mom',             sbFetchAll('os_mom', { order: [{ column: 'data' }, { column: 'filial_id' }] })]);

  if (!lite) {
    promessas.push(['produtos',           sbFetchAll('produtos', { order: [{ column: 'codigo' }, { column: 'filial_id' }, { column: 'id' }] })]);
    promessas.push(['comparativo',        sbFetchAll('comparativo', { order: [{ column: 'id' }] })]);
    promessas.push(['cidades',            sbFetchAll('cidades', { order: [{ column: 'id' }] })]);
    promessas.push(['acoes_tratadas',     sbFetchAll('acoes_tratadas', { order: [{ column: 'acao_id' }] })]);
    promessas.push(['produtos_mes',       sbFetchAll('produtos_mes', { order: [
      { column: 'mes', options: { ascending: false } },
      { column: 'filial_id' },
      { column: 'codigo' }
    ] })]);
    promessas.push(['vendas_itens',       sbFetchAll('vendas_itens_mom', { order: [
      { column: 'periodo_fim', options: { ascending: false } },
      { column: 'periodo_ini', options: { ascending: false } },
      { column: 'filial_id' },
      { column: 'cliente_norm' },
      { column: 'vendedor_id' }
    ] })]);
    promessas.push(['ligacoes_vendas',    sbFetchAll('ligacoes_vendas', { order: [{ column: 'id' }] })]);
    promessas.push(['clientes_importacoes', sbFetchAll('clientes_importacoes', { order: [
      { column: 'periodo_fim', options: { ascending: false } },
      { column: 'periodo_ini', options: { ascending: false } },
      { column: 'filial_id' },
      { column: 'cliente_norm' }
    ] })]);
  }

  out._consultadas = promessas.map(p => p[0]);
  const resultados = await Promise.allSettled(promessas.map(p => p[1]));

  resultados.forEach((r, i) => {
    const nome = promessas[i][0];
    if (r.status === 'rejected') {
      out._falhas.push({ tabela: nome, erro: r.reason && r.reason.message ? r.reason.message : 'desconhecido' });
      return;
    }
    if (r.value && r.value.error) {
      out._falhas.push({ tabela: nome, erro: r.value.error });
      return;
    }
    if (!r.value || !r.value.data) return;

    switch (nome) {
      case 'filiais':              out.filiais = r.value.data; break;
      case 'grupos':               out.grupos = r.value.data; break;
      case 'vendedores':           out.vendedores = r.value.data; break;
      case 'clientes':             out.clientes = r.value.data; break;
      case 'produtos':             out.produtos = r.value.data; break;
      case 'lancamentos':          out.lancamentos = r.value.data; break;
      case 'comparativo':          out.comparativo = r.value.data; break;
      case 'cidades':              out.cidades = r.value.data; break;
      case 'metas':                out.metas = r.value.data; break;
      case 'produtos_mes':         out.produtosMes = r.value.data; break;
      case 'vendas_itens':         out.vendasItens = r.value.data; break;
      case 'ligacoes':             out.ligacoes = r.value.data; break;
      case 'ligacoes_vendas':      out.ligacoesVendas = r.value.data; break;
      case 'clientes_importacoes': out.clientesImportacoes = r.value.data; break;
      case 'notas_1a1':            out.notas1a1 = r.value.data; break;
      case 'planos_acao':          out.planosAcao = r.value.data; break;
      case 'os_mom':               out.osMom = r.value.data; break;
      case 'acoes_tratadas':
        r.value.data.forEach(a => { out.acoesTratadas[a.acao_id] = new Date(a.tratado_em).getTime(); });
        break;
      case 'config':
        r.value.data.forEach(c => { out.config[c.chave] = c.valor; });
        break;
    }
  });

  return out;
}

// ============================================================
// APLICAR DADOS DO BANCO NO STATE
// ============================================================

export function aplicarDadosDoBanco(d) {
 if (d.filiais && d.filiais.length > 0) {
  state.filiais = d.filiais.map(f => ({
    id: f.id, nome: f.nome, uf: f.uf, grupoId: f.grupo_id, ativo: f.ativo,
    tipo: f.tipo || 'distribuidora', empresa: f.empresa || 'altafix', cnpj: f.cnpj || null
  }));
}
  if (d.grupos) state.grupos = d.grupos.map(g => ({ id: g.id, nome: g.nome }));
  if (d.vendedores && d.vendedores.length > 0) {
   state.vendedores = d.vendedores.map(v => ({
  id: v.id, user_id: v.user_id, nome: v.nome, email: v.email,
  meta: Number(v.meta), metaTicket: Number(v.meta_ticket),
  ativo: v.ativo, papel: v.papel,
  supervisor: v.papel === 'diretor', filialId: v.filial_id,
  codigoExterno: v.codigo_externo || null
}));
  }
  const consultou = (nome, chave) => Array.isArray(d._consultadas)
    ? d._consultadas.includes(nome) : Array.isArray(d[chave]);
  const falhou = nome => (d._falhas || []).some(f => {
    if (f.tabela !== nome) return false;
    console.error('[Clientes] Falha na consulta de ' + nome + ':', f.erro);
    return true;
  });
  if (consultou('clientes', 'clientes')) {
    // Uma resposta vazia é válida. Nunca deixar uma carteira antiga na tela.
    const erro = falhou('clientes');
    state._cargaCarteira.clientes = erro ? 'erro' : 'ok';
    state.clientes = (erro ? [] : (d.clientes || [])).filter(Boolean).map(c => ({
  id: c.id, filialId: c.filial_id, vendedor: c.vendedor_id,
  nome: c.nome, codigo: c.codigo, cidade: c.cidade, uf: c.uf, cnpj: c.cnpj, telefone: c.telefone,
  valorTotal: Number(c.valor_total), numCompras: c.num_compras,
  ultimaCompra: c.ultima_compra, primeiraCompra: c.primeira_compra,
  intervaloMedio: c.intervalo_medio, valorMedioMensal: Number(c.valor_medio_mensal),
  isConsumidor: !!c.is_consumidor,
  _datas: []
}));
  }
  if (d.produtos && d.produtos.length > 0) {
    state.produtos = d.produtos.map(p => ({
      id: p.id, filialId: p.filial_id, codigo: p.codigo,
      descricao: p.descricao, fabricante: p.fabricante,
      curva: p.curva, curvaOficial: p.curva,
      qtdVendida: Number(p.qtd_vendida), valorVendido: Number(p.valor_vendido),
      estoqueAtual: p.estoque_atual, estoqueMinimo: p.estoque_minimo
    }));
  }
  if (d.lancamentos && d.lancamentos.length > 0) {
    state.lancamentos = d.lancamentos.map(l => ({
      id: l.id, filialId: l.filial_id, vendedor: l.vendedor_id,
      data: l.data, valor: Number(l.valor), pedidos: l.pedidos,
      desconto: Number(l.desconto), obs: l.obs
    }));
  }
  if (d.comparativo && d.comparativo.length > 0) {
    state.comparativo = d.comparativo.map(m => ({
      id: m.id, filialId: m.filial_id, mes: m.mes,
      fat2025: Number(m.fat2025), ped2025: m.ped2025,
      fat2026: Number(m.fat2026), ped2026: m.ped2026,
      vendedores: m.vendedores || {}
    }));
  }
  if (d.cidades && d.cidades.length > 0) {
    state.cidades = d.cidades.map(c => ({
      id: c.id, filialId: c.filial_id, nome: c.nome, uf: c.uf,
      totalValor: Number(c.total_valor), qtdVendas: c.qtd_vendas,
      numClientes: c.num_clientes, clientes: c.clientes || [],
      ticketMedio: c.qtd_vendas > 0 ? Number(c.total_valor) / c.qtd_vendas : 0,
      mesKey: c.mes || ''
    }));
  }
  if (d.metas && d.metas.length > 0) {
    state.metas = d.metas.map(m => ({
      id: m.id, vendedorId: m.vendedor_id, mes: m.mes,
      metaFaturamento: Number(m.meta_faturamento), metaTicket: Number(m.meta_ticket)
    }));
  }
  if (d.produtosMes && d.produtosMes.length > 0) {
    state.produtosMes = d.produtosMes.map(p => ({
      filialId: p.filial_id, mes: p.mes, codigo: p.codigo,
      descricao: p.descricao, fabricante: p.fabricante || '',
      curva: p.curva || '', qtd: Number(p.qtd) || 0, valor: Number(p.valor) || 0
    }));
  }
  if (d.vendasItens && d.vendasItens.length > 0) {
    state.vendasItens = d.vendasItens.map(v => ({
      filialId: v.filial_id, periodoIni: v.periodo_ini, periodoFim: v.periodo_fim,
      clienteNorm: v.cliente_norm, produtoCodigo: v.produto_codigo,
      produtoDescricao: v.produto_descricao, vendedor: v.vendedor_id,
      valor: Number(v.valor) || 0, qtd: Number(v.qtd) || 0
    }));
  }
  if (d.ligacoes && d.ligacoes.length > 0) {
    state.ligacoes = d.ligacoes.map(l => ({
      id: l.id, filialId: l.filial_id, vendedor: l.vendedor_id,
      data: l.data, codigo: l.codigo, empresa: l.empresa,
      clienteNorm: l.cliente_norm, contato: l.contato, telefone: l.telefone,
      cidade: l.cidade, estado: l.estado, status: l.status,
      valor: Number(l.valor) || 0, proximo: l.proximo, obs: l.obs
    }));
  }
  if (d.ligacoesVendas && d.ligacoesVendas.length > 0) {
    state.ligacoesVendas = d.ligacoesVendas.map(lv => ({
      id: lv.id, ligacaoId: lv.ligacao_id, clienteNorm: lv.cliente_norm,
      filialId: lv.filial_id, vendedor: lv.vendedor_id,
      dataLigacao: lv.data_ligacao, dataVenda: lv.data_venda,
      valorVenda: Number(lv.valor_venda) || 0, diasEntre: lv.dias_entre
    }));
  }
  if (consultou('clientes_importacoes', 'clientesImportacoes')) {
    const erro = falhou('clientes_importacoes');
    state._cargaCarteira.historico = erro ? 'erro' : 'ok';
    state.clientesImportacoes = (erro ? [] : (d.clientesImportacoes || [])).filter(Boolean).map(r => ({
      filialId: r.filial_id, periodoIni: r.periodo_ini, periodoFim: r.periodo_fim,
      clienteNorm: r.cliente_norm, nome: r.nome, codigo: r.codigo, cidade: r.cidade, uf: r.uf,
      vendedor: r.vendedor_id, valor: Number(r.valor) || 0,
      numCompras: r.num_compras || 0, ultimaCompra: r.ultima_compra
    }));
  }
  if (d.notas1a1 && d.notas1a1.length > 0) {
    state.notas1a1 = d.notas1a1.map(n => ({
      id: n.id, vendedorId: n.vendedor_id, mes: n.mes, texto: n.texto, atualizadoEm: n.atualizado_em
    }));
  }
  if (d.planosAcao && d.planosAcao.length > 0) {
    state.planosAcao = d.planosAcao.map(p => ({
      id: p.id, filialId: p.filial_id, vendedorId: p.vendedor_id, mes: p.mes,
      descricao: p.descricao, impacto: p.impacto, prazo: p.prazo, status: p.status
    }));
  }
  if (d.osMom) {
    state.osMom = d.osMom.map(o => ({
      filialId: o.filial_id,
      data: o.data,
      numOs: Number(o.num_os) || 0
    }));
  }
  if (d.acoesTratadas) state.acoesTratadas = Object.assign(state.acoesTratadas, d.acoesTratadas);
  if (d.config && d.config.geral) state.config = Object.assign(state.config, d.config.geral);
}

// ============================================================
// FUNÇÕES DE SALVAR E SINCRONIZAR
// ============================================================

export async function sbSalvarNota1a1(vendedorId, mes, texto) {
  if (!session.sb) return false;
  const payload = { vendedor_id: vendedorId, mes: mes, texto: texto, atualizado_em: new Date().toISOString() };
  const { error } = await session.sb.from('notas_1a1').upsert(payload, { onConflict: 'vendedor_id,mes' });
  if (error) throw new Error(error.message);
  return true;
}

export async function sbSalvarPlanoAcao(payload) {
  if (!session.sb) return false;
  const { error } = await session.sb.from('planos_acao').insert(payload);
  if (error) throw new Error(error.message);
  return true;
}

export async function sbTogglePlanoAcao(id, novoStatus) {
  if (!session.sb) return false;
  const { error } = await session.sb.from('planos_acao').update({ status: novoStatus }).eq('id', id);
  if (error) throw new Error(error.message);
  return true;
}

export async function sbDeletarPlanoAcao(id) {
  if (!session.sb) return false;
  const { error } = await session.sb.from('planos_acao').delete().eq('id', id);
  if (error) throw new Error(error.message);
  return true;
}

export async function sbTransferirCarteira(origemId, destinoId, filialId) {
  if (!origemId || !destinoId || !filialId) throw new Error('Dados incompletos para transferência.');

  const { error: erroClientes } = await session.sb
    .from('clientes')
    .update({ vendedor_id: destinoId })
    .eq('filial_id', filialId)
    .eq('vendedor_id', origemId);

  if (erroClientes) throw new Error('Erro ao transferir clientes: ' + erroClientes.message);

  const { error: erroLigacoes } = await session.sb
    .from('ligacoes')
    .update({ vendedor_id: destinoId })
    .eq('filial_id', filialId)
    .eq('vendedor_id', origemId)
    .in('status', ['prospeccao', 'retornar', 'aguardando']);

  if (erroLigacoes) console.warn('Aviso: Não foi possível transferir as ligações pendentes.', erroLigacoes.message);

  return true;
}

// ============================================================
// CRUZAMENTO DE CÓDIGO E IMPORTAÇÃO
// ============================================================

export async function sbUpsertCadastroClientes(lista, filialId) {
  if (!lista || lista.length === 0) return 0;

  const dedup = {};
  lista.forEach(c => {
    if (!c.codigo) return;
    const k = String(c.codigo).trim();
    dedup[k] = {
      filial_id: filialId,
      codigo: k,
      nome: c.nome,
      cnpj: c.cnpj,
      telefone: c.telefone,
      cidade: c.cidade,
      vendedor_id: null,
      valor_total: 0,
      num_compras: 0,
      ultima_compra: null,
      primeira_compra: null,
      intervalo_medio: 30,
      valor_medio_mensal: 0
    };
  });

  const payload = Object.values(dedup);
  let total = 0;

  for (let i = 0; i < payload.length; i += 500) {
    const chunk = payload.slice(i, i + 500);
    const r = await session.sb.from('clientes').upsert(chunk, { onConflict: 'filial_id,codigo' });
    if (r.error) throw new Error('Erro ao salvar cadastro de clientes: ' + r.error.message);
    total += chunk.length;
  }

  return total;
}

export function construirMapaVendedores() {
  const mapa = {};
  state.vendedores.forEach(v => {
    if (v.id) {
      mapa[v.id] = v.id;
      mapa[normalizarNomeCliente(v.nome)] = v.id;
    }
  });
  return mapa;
}

export async function sbUpsertClientes(lista, filialId, vendedoresMap) {
  if (!lista || lista.length === 0) return 0;

  const porPeriodo = {};
  lista.forEach(c => {
    const pIni = c.periodoIni || '';
    const pFim = c.periodoFim || pIni;
    if (!pIni) return;
    const k = pIni + '|' + pFim;
    if (!porPeriodo[k]) porPeriodo[k] = { pIni, pFim, clientes: [] };
    porPeriodo[k].clientes.push(c);
  });

  const periodos = Object.keys(porPeriodo);
  for (let pIdx = 0; pIdx < periodos.length; pIdx++) {
    const p = porPeriodo[periodos[pIdx]];
    const clientesDoPeriodo = p.clientes;
    const dedup = {};
    clientesDoPeriodo.forEach(c => {
      const k = normalizarNomeCliente(c.nome);
      if (!dedup[k]) dedup[k] = Object.assign({}, c);
      else {
        dedup[k].valorTotal = (dedup[k].valorTotal || 0) + (c.valorTotal || 0);
        dedup[k].numCompras = (dedup[k].numCompras || 0) + (c.numCompras || 0);
        if (c.ultimaCompra && (!dedup[k].ultimaCompra || c.ultimaCompra > dedup[k].ultimaCompra)) dedup[k].ultimaCompra = c.ultimaCompra;
        if (c.primeiraCompra && (!dedup[k].primeiraCompra || c.primeiraCompra < dedup[k].primeiraCompra)) dedup[k].primeiraCompra = c.primeiraCompra;
      }
    });

    const payload = Object.values(dedup).map(c => ({
      filial_id: filialId, periodo_ini: p.pIni, periodo_fim: p.pFim,
      cliente_norm: normalizarNomeCliente(c.nome), nome: c.nome || 'Cliente Sem Nome',
      codigo: c.codigo || null, cidade: c.cidade || null, uf: c.uf || null,
      vendedor_id: c.vendedor && vendedoresMap[c.vendedor] ? vendedoresMap[c.vendedor] : null,
      valor: c.valorTotal || 0, num_compras: c.numCompras || 0,
      ultima_compra: c.ultimaCompra || null, primeira_compra_no_mes: c.primeiraCompra || null
    }));

    const del = await session.sb.from('clientes_importacoes')
      .delete().eq('filial_id', filialId).eq('periodo_ini', p.pIni).eq('periodo_fim', p.pFim);
    if (del.error) throw new Error('Erro ao limpar importações antigas: ' + del.error.message);

    for (let i = 0; i < payload.length; i += 500) {
      const chunk = payload.slice(i, i + 500);
      const r = await session.sb.from('clientes_importacoes').upsert(chunk, { onConflict: 'filial_id,periodo_ini,periodo_fim,cliente_norm' });
      if (r.error) throw new Error('Erro ao salvar histórico de importação: ' + r.error.message);
    }
  }

  const existentes = await sbFetchAll('clientes', {
    eq: { filial_id: filialId },
    order: [{ column: 'nome' }, { column: 'id' }]
  });
  const mapaClientes = {};
  (existentes.data || []).forEach(c => {
    mapaClientes[normalizarNomeCliente(c.nome || '')] = c;
  });

  const todas = await sbFetchAll('clientes_importacoes', {
    eq: { filial_id: filialId },
    order: [
      { column: 'periodo_fim', options: { ascending: false } },
      { column: 'periodo_ini', options: { ascending: false } },
      { column: 'cliente_norm' }
    ]
  });

  const agregadoPorId = {};

  (todas.data || []).forEach(row => {
    const norm = row.cliente_norm;
    const cli = mapaClientes[norm];
    if (!cli) return;

    if (!agregadoPorId[cli.id]) {
      agregadoPorId[cli.id] = {
        id: cli.id,
        filial_id: cli.filial_id || filialId,
        nome: cli.nome || row.nome || 'Cliente Sem Nome',
        codigo: cli.codigo || row.codigo,
        vendedor_id: cli.vendedor_id,
        valor_total: 0,
        num_compras: 0,
        ultima_compra: null,
        primeira_compra: null,
        cidade: cli.cidade || row.cidade,
        uf: cli.uf || row.uf,
        _datas: [],
        _periodos: []
      };
    }

    const a = agregadoPorId[cli.id];
    a.valor_total += Number(row.valor) || 0;
    a.num_compras += Number(row.num_compras) || 0;

    if (row.periodo_ini && (!a.primeira_compra || row.periodo_ini < a.primeira_compra)) a.primeira_compra = row.periodo_ini;
    if (row.ultima_compra) {
      if (!a.ultima_compra || row.ultima_compra > a.ultima_compra) a.ultima_compra = row.ultima_compra;
      if (a._datas.indexOf(row.ultima_compra) < 0) a._datas.push(row.ultima_compra);
    }
    if (row.vendedor_id && !a.vendedor_id) a.vendedor_id = row.vendedor_id;
    if (row.cidade && !a.cidade) { a.cidade = row.cidade; a.uf = row.uf; }

    a._periodos.push({ periodoIni: row.periodo_ini, valor: Number(row.valor) || 0 });
  });

  const paraAtualizar = [];

  Object.values(agregadoPorId).forEach(a => {
    a._datas.sort();
    let intervaloMedio = 30;
    if (a._datas.length > 1) {
      const diffs = [];
      for (let d = 1; d < a._datas.length; d++) {
        const diff = diffDias(a._datas[d - 1], a._datas[d]);
        if (diff > 0) diffs.push(diff);
      }
      if (diffs.length > 0) {
        diffs.sort((x, y) => x - y);
        const mid = Math.floor(diffs.length / 2);
        intervaloMedio = diffs.length % 2 === 1 ? diffs[mid] : Math.round((diffs[mid - 1] + diffs[mid]) / 2);
      }
    }
    if (intervaloMedio < 1) intervaloMedio = 1;

    let valorMedioMensal = 0;
    if (a._periodos.length > 0 && a.ultima_compra) {
      a._periodos.sort((p1, p2) => (p1.periodoIni || '').localeCompare(p2.periodoIni || ''));
      const ultima = new Date(a.ultima_compra + 'T12:00:00');
      const corte = new Date(ultima); corte.setDate(corte.getDate() - 90);
      const corteIso = corte.getFullYear() + '-' + String(corte.getMonth() + 1).padStart(2, '0') + '-' + String(corte.getDate()).padStart(2, '0');
      const recentes = a._periodos.filter(p => p.periodoIni >= corteIso && p.periodoIni <= a.ultima_compra);
      if (recentes.length > 0) {
        valorMedioMensal = recentes.reduce((s, p) => s + p.valor, 0) / 3;
      } else {
        const span = diffDias(a.primeira_compra, a.ultima_compra);
        const meses = Math.max(1, Math.round(span / 30) + 1);
        valorMedioMensal = a.valor_total / meses;
      }
    }

    paraAtualizar.push({
      id: a.id,
      filial_id: a.filial_id,
      nome: a.nome,
      codigo: a.codigo,
      vendedor_id: a.vendedor_id,
      valor_total: a.valor_total,
      num_compras: a.num_compras,
      ultima_compra: a.ultima_compra,
      primeira_compra: a.primeira_compra,
      intervalo_medio: intervaloMedio,
      valor_medio_mensal: valorMedioMensal,
      cidade: a.cidade || null,
      uf: a.uf || null
    });
  });

  for (let i = 0; i < paraAtualizar.length; i += 500) {
    const chunk = paraAtualizar.slice(i, i + 500);
    const r = await session.sb.from('clientes').upsert(chunk, { onConflict: 'id' });
    if (r.error) throw new Error('Erro ao atualizar as métricas de vendas dos clientes: ' + r.error.message);
  }

  return paraAtualizar.length;
}

export async function sbUpsertProdutos(lista, filialId) {
  if (!lista || lista.length === 0) return 0;
  const dedup = {};
  lista.forEach(p => {
    if (!p.codigo) return;
    const k = String(p.codigo).trim();
    if (!dedup[k]) {
      dedup[k] = {
        codigo: k, descricao: p.descricao, fabricante: p.fabricante || null,
        curva: p.curva || p.curvaOficial || null, qtdVendida: p.qtdVendida || 0, valorVendido: p.valorVendido || 0,
        estoqueAtual: p.estoqueAtual, estoqueMinimo: p.estoqueMinimo
      };
    } else {
      dedup[k].qtdVendida += (p.qtdVendida || 0);
      dedup[k].valorVendido += (p.valorVendido || 0);
      if (!dedup[k].fabricante && p.fabricante) dedup[k].fabricante = p.fabricante;
      if (!dedup[k].curva && (p.curva || p.curvaOficial)) dedup[k].curva = p.curva || p.curvaOficial;
    }
  });

  const pm = await sbFetchAll('produtos_mes', {
    select: 'codigo, descricao, fabricante, curva',
    eq: { filial_id: filialId },
    order: [
      { column: 'mes', options: { ascending: false } },
      { column: 'codigo' }
    ]
  });
  const mapaPM = {};
  (pm.data || []).forEach(p => {
    if (!mapaPM[p.codigo]) mapaPM[p.codigo] = { descricao: null, fabricante: null, curva: null };
    if (p.descricao && !mapaPM[p.codigo].descricao) mapaPM[p.codigo].descricao = p.descricao;
    if (p.fabricante && !mapaPM[p.codigo].fabricante) mapaPM[p.codigo].fabricante = p.fabricante;
    if (p.curva && !mapaPM[p.codigo].curva) mapaPM[p.codigo].curva = p.curva;
  });

  const existentes = await sbFetchAll('produtos', {
    select: 'id, codigo, curva, estoque_atual, estoque_minimo, fabricante',
    eq: { filial_id: filialId },
    order: [{ column: 'codigo' }, { column: 'id' }]
  });
  if (existentes.error) throw new Error('produtos select: ' + existentes.error);
  const mapaAnt = {};
  (existentes.data || []).forEach(p => { mapaAnt[p.codigo] = p; });

  const payload = Object.keys(dedup).map(k => {
    const p = dedup[k];
    const ant = mapaAnt[k];
    const pmInfo = mapaPM[k] || {};
    return {
      filial_id: filialId, codigo: p.codigo,
      descricao: pmInfo.descricao || p.descricao,
      fabricante: pmInfo.fabricante || (ant && ant.fabricante) || p.fabricante || null,
      curva: pmInfo.curva || (ant && ant.curva) || p.curva || null,
      qtd_vendida: p.qtdVendida || 0, valor_vendido: p.valorVendido || 0,
      estoque_atual: (ant && ant.estoque_atual != null) ? ant.estoque_atual : (p.estoqueAtual != null ? p.estoqueAtual : null),
      estoque_minimo: (ant && ant.estoque_minimo != null) ? ant.estoque_minimo : (p.estoqueMinimo != null ? p.estoqueMinimo : null)
    };
  });

  const del = await session.sb.from('produtos').delete().eq('filial_id', filialId);
  if (del.error) throw new Error('produtos delete: ' + del.error.message);

  let total = 0;
  for (let i = 0; i < payload.length; i += 500) {
    const chunk = payload.slice(i, i + 500);
    const r = await session.sb.from('produtos').insert(chunk);
    if (r.error) throw new Error('produtos insert: ' + r.error.message);
    total += chunk.length;
  }
  return total;
}

export async function sbUpsertLancamentos(lista, filialId, vendedoresMap) {
  if (!lista || lista.length === 0) return 0;
  const datas = [];
  lista.forEach(l => { if (datas.indexOf(l.data) < 0) datas.push(l.data); });

  const del = await session.sb.from('lancamentos').delete().eq('filial_id', filialId).in('data', datas);
  if (del.error) throw new Error('lancamentos delete: ' + del.error.message);

  const paraInserir = [];
  lista.forEach(l => {
    const vid = vendedoresMap[l.vendedor] || l.vendedor;
    if (!vid) return;
    paraInserir.push({
      filial_id: filialId, vendedor_id: vid, data: l.data,
      valor: l.valor || 0, pedidos: l.pedidos || 0, desconto: l.desconto || 0, obs: l.obs || null
    });
  });

  let total = 0;
  for (let i = 0; i < paraInserir.length; i += 500) {
    const chunk = paraInserir.slice(i, i + 500);
    const r = await session.sb.from('lancamentos').insert(chunk);
    if (r.error) throw new Error('lancamentos insert: ' + r.error.message);
    total += chunk.length;
  }
  return total;
}

export async function sbUpsertCidades(lista, filialId, mesKey) {
  if (!lista || lista.length === 0) return 0;
  const listaMes = lista.filter(c => (c.mesKey || mesKey) === mesKey);
  if (listaMes.length === 0) return 0;

  await session.sb.from('cidades').delete().eq('filial_id', filialId).eq('mes', mesKey);

  const payload = listaMes.map(c => ({
    filial_id: filialId, nome: c.nome, uf: c.uf || null,
    total_valor: c.totalValor || 0, qtd_vendas: c.qtdVendas || 0,
    num_clientes: c.numClientes || 0, clientes: c.clientes || [], mes: mesKey
  }));

  let total = 0;
  for (let i = 0; i < payload.length; i += 500) {
    const chunk = payload.slice(i, i + 500);
    const r = await session.sb.from('cidades').insert(chunk);
    if (r.error) throw new Error('cidades: ' + r.error.message);
    total += chunk.length;
  }
  return total;
}

export async function sbUpsertComparativo(lista, filialId) {
  if (!lista || lista.length === 0) return 0;
  const meses = lista.map(m => m.mes);
  await session.sb.from('comparativo').delete().eq('filial_id', filialId).in('mes', meses);

  const payload = lista.map(m => ({
    filial_id: filialId, mes: m.mes,
    fat2025: m.fat2025 || 0, ped2025: m.ped2025 || 0,
    fat2026: m.fat2026 || 0, ped2026: m.ped2026 || 0, vendedores: m.vendedores || {}
  }));

  const r = await session.sb.from('comparativo').insert(payload);
  if (r.error) throw new Error('comparativo: ' + r.error.message);
  return payload.length;
}

export async function sbUpsertProdutosMes(lista, filialId, mes) {
  if (!lista || lista.length === 0) return 0;
  const mapa = {};
  lista.forEach(p => {
    if (!p.codigo) return;
    if (!mapa[p.codigo]) {
      mapa[p.codigo] = {
        filial_id: filialId, mes, codigo: p.codigo, descricao: p.descricao,
        fabricante: p.fabricante || null, curva: p.curvaOficial || null, qtd: p.qtd || 0, valor: p.valor || 0
      };
    } else {
      mapa[p.codigo].qtd += (p.qtd || 0);
      mapa[p.codigo].valor += (p.valor || 0);
    }
  });

  const payload = Object.values(mapa);
  const del = await session.sb.from('produtos_mes').delete().eq('filial_id', filialId).eq('mes', mes);
  if (del.error) throw new Error('produtos_mes delete: ' + del.error.message);

  let total = 0;
  for (let i = 0; i < payload.length; i += 500) {
    const chunk = payload.slice(i, i + 500);
    const r = await session.sb.from('produtos_mes').upsert(chunk, { onConflict: 'filial_id,mes,codigo' });
    if (r.error) throw new Error('produtos_mes: ' + r.error.message);
    total += chunk.length;
  }
  return total;
}

export async function sbUpsertVendasItens(lista, filialId) {
  if (!lista || lista.length === 0) return 0;
  const porPeriodo = {};
  lista.forEach(v => {
    const pIni = v.periodoIni || '';
    const pFim = v.periodoFim || pIni;
    if (!pIni) return;
    const k = pIni + '|' + pFim;
    if (!porPeriodo[k]) porPeriodo[k] = { pIni, pFim, itens: [] };
    porPeriodo[k].itens.push(v);
  });

  const periodos = Object.keys(porPeriodo);
  let total = 0;

  for (let pIdx = 0; pIdx < periodos.length; pIdx++) {
    const p = porPeriodo[periodos[pIdx]];
    const itensDoPeriodo = p.itens;
    const del = await session.sb.from('vendas_itens').delete().eq('filial_id', filialId).eq('periodo_ini', p.pIni).eq('periodo_fim', p.pFim);
    if (del.error) throw new Error('vendas_itens delete: ' + del.error.message);

    const payload = itensDoPeriodo.map(v => ({
      filial_id: filialId, periodo_ini: p.pIni, periodo_fim: p.pFim,
      cliente_norm: v.clienteNorm, produto_codigo: v.produtoCodigo,
      vendedor_id: v.vendedor || null, produto_descricao: v.produtoDescricao,
      valor: v.valor || 0, qtd: v.qtd || 0
    }));

    for (let i = 0; i < payload.length; i += 500) {
      const chunk = payload.slice(i, i + 500);
      const r = await session.sb.from('vendas_itens').insert(chunk);
      if (r.error) throw new Error('vendas_itens: ' + r.error.message);
      total += chunk.length;
    }
  }
  return total;
}

export async function sbAplicarEstoqueABC(lista, filialId) {
  if (!lista || lista.length === 0) return 0;
  if (!filialId) throw new Error('sbAplicarEstoqueABC: filialId é obrigatório');

  const todos = await sbFetchAll('produtos', {
    select: 'id, codigo',
    eq: { filial_id: filialId },
    order: [{ column: 'codigo' }, { column: 'id' }]
  });
  if (todos.error) throw new Error('produtos select: ' + todos.error);

  const mapa = {};
  (todos.data || []).forEach(p => { mapa[p.codigo] = p.id; });

  const paraAtualizar = [];
  lista.forEach(item => {
    if (!mapa[item.codigo]) return;
    paraAtualizar.push({
      id: mapa[item.codigo], codigo: item.codigo, fabricante: item.fabricante || null,
      curva: item.curvaOficial || null,
      estoque_atual: item.estoqueAtual != null ? item.estoqueAtual : null,
      estoque_minimo: item.estoqueMinimo != null ? item.estoqueMinimo : null
    });
  });

  let total = 0;
  for (let i = 0; i < paraAtualizar.length; i += 500) {
    const chunk = paraAtualizar.slice(i, i + 500);
    const r = await session.sb.from('produtos').upsert(chunk, { onConflict: 'id' });
    if (r.error) throw new Error('produtos upsert: ' + r.error.message);
    total += chunk.length;
  }
  return total;
}

export async function sbSincronizarBasesPendentes() {
  const st = document.getElementById('erp-status');
  if (!basesPreview.filialImport) throw new Error('Sem filial definida');

  const filialId = basesPreview.filialImport;
  const vMap = construirMapaVendedores();
  const log = [];
  const status = msg => { log.push(msg); if (st) st.innerHTML = log.join('<br>'); };
  const arr = x => Array.isArray(x) ? x : [];

  status('⏳ Sincronizando...');

  if (arr(basesPreview.cadastroClientes).length > 0) {
    const n = await sbUpsertCadastroClientes(basesPreview.cadastroClientes, filialId);
    status('✓ ' + n + ' clientes atualizados com CNPJ/Tel');
  }
  if (arr(basesPreview.clientes).length > 0) {
    const n = await sbUpsertClientes(basesPreview.clientes, filialId, vMap);
    status('✓ ' + n + ' clientes de vendas atualizados');
  }
  if (arr(basesPreview.produtos).length > 0) {
    const n = await sbUpsertProdutos(basesPreview.produtos, filialId);
    status('✓ ' + n + ' produtos');
  }
  if (arr(basesPreview.lancamentosMulti).length > 0) {
    const n = await sbUpsertLancamentos(basesPreview.lancamentosMulti, filialId, vMap);
    status('✓ ' + n + ' lançamentos');
  }
  if (arr(basesPreview.vendasItens).length > 0) {
    const n = await sbUpsertVendasItens(basesPreview.vendasItens, filialId);
    status('✓ ' + n + ' pares cliente×produto');
  }
  if (arr(basesPreview.cidades).length > 0) {
    const mesesImp = arr(basesPreview._mesesImport);
    if (mesesImp.length > 0) {
      for (let i = 0; i < mesesImp.length; i++) {
        const mimp = mesesImp[i];
        if (!mimp || !mimp.mes || arr(mimp.cidades).length === 0) continue;
        const n = await sbUpsertCidades(mimp.cidades, filialId, mimp.mes);
        status('✓ ' + n + ' cidades (' + mimp.mes + ')');
      }
    } else if (basesPreview.periodoInicio) {
      const mesKey = basesPreview.periodoInicio.slice(0, 7);
      const n = await sbUpsertCidades(basesPreview.cidades, filialId, mesKey);
      status('✓ ' + n + ' cidades (' + mesKey + ')');
    }
  }
  if (arr(basesPreview.comparativo).length > 0) {
    const n = await sbUpsertComparativo(basesPreview.comparativo, filialId);
    status('✓ ' + n + ' meses comparativo');
  }
  if (arr(basesPreview.estoqueABC).length > 0) {
    const mesesABC = arr(basesPreview._mesesABC);
    if (mesesABC.length > 0) {
      for (let j = 0; j < mesesABC.length; j++) {
        const ma = mesesABC[j];
        if (!ma || !ma.mes || arr(ma.itens).length === 0) continue;
        const n = await sbUpsertProdutosMes(ma.itens, filialId, ma.mes);
        status('✓ ' + n + ' produtos_mes (' + ma.mes + ')');
      }
    } else if (basesPreview.abcPeriodoInicio) {
      const mesABC = basesPreview.abcPeriodoInicio.slice(0, 7);
      const n = await sbUpsertProdutosMes(basesPreview.estoqueABC, filialId, mesABC);
      status('✓ ' + n + ' produtos_mes (' + mesABC + ')');
    }
    status('⏳ Aplicando curva/estoque em produtos...');
    try {
      const n = await sbAplicarEstoqueABC(basesPreview.estoqueABC, filialId);
      status('✓ ' + n + ' itens com curva/estoque');
    } catch (errAplicar) {
      status('⚠ falha ao aplicar curva: ' + errAplicar.message);
    }
  }
  status('✅ Sincronizado!');
}