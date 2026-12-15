// ============================================================
// calc_diagnostico.js — MoM (Fonte: vendas_itens com fallback)
// ============================================================
// Regra de ouro:
//  - Quando state.vendasItens tem dados, usamos como fonte da
//    agregação por cliente/vendedor (tem vendedor_id em cada linha).
//  - Caso contrário (carregamento inicial lite ou base legada),
//    caímos para clientesImportacoes (comportamento anterior).
//  - Totais (faturamento/pedidos) continuam vindo de lancamentos
//    quando não há filtro de cidade, garantindo paridade com Cockpit.
//  - Pedidos em filtro de cidade continuam vindo de
//    clientesImportacoes (única tabela com num_compras).
//  - Use USE_VENDAS_ITENS = false para reverter ao comportamento
//    anterior sem reescrever o arquivo.
// ============================================================

import { state, ui } from './state.js';
import { normalizarNomeCliente } from './utils.js';
import { calcDiasUteisNoMes, calcDiasUteisDecorridos, filialNoEscopo } from './calc.js';

const USE_VENDAS_ITENS = true;

const PISO_CLIENTE = 50;
const PISO_CIDADE = 500;
const CIDADE_FALLBACK = 'MARABÁ';

export function listarMesesComDados(vendedorId) {
  const set = new Set();
  (state.lancamentos || []).forEach(l => {
    if (vendedorId && vendedorId !== 'all' && l.vendedor !== vendedorId) return;
    if (l.data) set.add(l.data.slice(0, 7));
  });
  if (set.size === 0) {
    (state.clientesImportacoes || []).forEach(ci => {
      if (vendedorId && vendedorId !== 'all' && ci.vendedor !== vendedorId) return;
      if (ci.periodoIni) set.add(ci.periodoIni.slice(0, 7));
    });
  }
  const hj = new Date();
  const mesAtualKey = hj.getFullYear() + '-' + String(hj.getMonth() + 1).padStart(2, '0');
  set.add(mesAtualKey);
  return Array.from(set).sort().reverse();
}

// ------------------------------------------------------------
// Datas em "dias desde epoch" (sem alocação de Date)
// ------------------------------------------------------------
function isoToDay(s) {
  const y = +s.slice(0, 4);
  const m = +s.slice(5, 7);
  const d = +s.slice(8, 10);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function rangeDoMesDays(mesStr, diaMax) {
  const [ano, mes] = mesStr.split('-').map(Number);
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const fim = Math.min(diaMax || ultimoDia, ultimoDia);
  const iniStr = mesStr + '-01';
  const fimStr = mesStr + '-' + String(fim).padStart(2, '0');
  return {
    iniStr, fimStr,
    iniDay: isoToDay(iniStr),
    fimDay: isoToDay(fimStr),
    ultimoDia
  };
}

function overlapDias(pIniDay, pFimDay, range) {
  const ini = pIniDay > range.iniDay ? pIniDay : range.iniDay;
  const fim = pFimDay < range.fimDay ? pFimDay : range.fimDay;
  return fim - ini + 1;
}

function resolveCidadeKey(cidade) {
  const raw = String(cidade || '').trim();
  if (!raw) return { key: normalizarNomeCliente(CIDADE_FALLBACK), display: CIDADE_FALLBACK };
  const n = normalizarNomeCliente(raw);
  if (!n || n === 'SEM CIDADE') return { key: normalizarNomeCliente(CIDADE_FALLBACK), display: CIDADE_FALLBACK };
  return { key: n, display: raw };
}

// ------------------------------------------------------------
// Contexto (memoizado por referência de array)
// ------------------------------------------------------------
function buildContext() {
  const cached = state._ctxCache;
  if (cached &&
      cached.clientesRef === state.clientes &&
      cached.impRef === state.clientesImportacoes &&
      cached.vendRef === state.vendedores) {
    return cached.ctx;
  }

  const clientesPorCodigo = {};
  const clientesPorNorm = {};
  (state.clientes || []).forEach(c => {
    if (c.codigo) clientesPorCodigo[String(c.codigo)] = c;
    if (c.nome) clientesPorNorm[normalizarNomeCliente(c.nome)] = c;
  });

  const ciPorCodigo = {};
  const ciPorNorm = {};
  (state.clientesImportacoes || []).forEach(r => {
    if (r.codigo) ciPorCodigo[String(r.codigo)] = r;
    if (r.clienteNorm) ciPorNorm[r.clienteNorm] = r;
  });

  const normToCodigo = {};
  (state.clientes || []).forEach(c => {
    if (c.codigo && c.nome) normToCodigo[normalizarNomeCliente(c.nome)] = String(c.codigo);
  });

  const adminIds = new Set(
    (state.vendedores || [])
      .filter(v => v.papel === 'administrativo')
      .map(v => v.id)
  );

  function resolveCodigo(r) {
    if (r.codigo) return String(r.codigo);
    const n = r.clienteNorm || normalizarNomeCliente(r.nome || '');
    return normToCodigo[n] || null;
  }

  const ctx = { clientesPorCodigo, clientesPorNorm, ciPorCodigo, ciPorNorm, normToCodigo, resolveCodigo, adminIds };
  state._ctxCache = {
    clientesRef: state.clientes,
    impRef: state.clientesImportacoes,
    vendRef: state.vendedores,
    ctx
  };
  return ctx;
}

// ------------------------------------------------------------
// Helper: pedidos (clientesImportacoes) — só usado no filtro de cidade
// ------------------------------------------------------------
function somarPedidosImportacoes(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx) {
  let pedidosAt = 0, pedidosAnt = 0;
  const atRange = rangeDoMesDays(mesRefStr, diaRef);
  const antRange = rangeDoMesDays(mesAntStr, diaRef);
  const normCidade = cidadeFiltro ? normalizarNomeCliente(cidadeFiltro) : null;
  const ehTodosVendedores = !vendedorId || vendedorId === 'all';
  const dayCache = new Map();
  function dayOf(s) {
    let v = dayCache.get(s);
    if (v === undefined) { v = isoToDay(s); dayCache.set(s, v); }
    return v;
  }

  const ci = state.clientesImportacoes || [];
  for (let i = 0; i < ci.length; i++) {
    const r = ci[i];
    if (!r || !r.periodoIni) continue;
    if (r.filialId && !filialNoEscopo(r.filialId, ui.escopoAtual)) continue;

    if (!ehTodosVendedores) {
      if (r.vendedor !== vendedorId) continue;
    } else {
      if (r.vendedor && ctx.adminIds.has(r.vendedor)) continue;
      // mesmo critério do legado: null entra em "Todo o time"
    }

    if (cidadeFiltro) {
      let cid = r.cidade;
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') {
        const cod = ctx.resolveCodigo(r);
        const c = cod ? ctx.clientesPorCodigo[cod] : null;
        if (c && c.cidade) cid = c.cidade;
      }
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') cid = CIDADE_FALLBACK;
      if (normalizarNomeCliente(cid) !== normCidade) continue;
    }

    const pIni = r.periodoIni.slice(0, 10);
    const pFim = (r.periodoFim || r.periodoIni).slice(0, 10);
    const pIniDay = dayOf(pIni);
    const pFimDay = dayOf(pFim);
    const totalDias = pFimDay - pIniDay + 1;
    if (totalDias <= 0) continue;

    const ovAt = overlapDias(pIniDay, pFimDay, atRange);
    const ovAnt = overlapDias(pIniDay, pFimDay, antRange);
    if (ovAt <= 0 && ovAnt <= 0) continue;

    const numComp = r.numCompras || 1;
    if (ovAt > 0) {
      const prop = totalDias === 1 ? 1 : (ovAt / totalDias);
      pedidosAt += totalDias === 1 ? numComp : Math.round(numComp * prop);
    }
    if (ovAnt > 0) {
      const prop = totalDias === 1 ? 1 : (ovAnt / totalDias);
      pedidosAnt += totalDias === 1 ? numComp : Math.round(numComp * prop);
    }
  }
  return { pedidosAt, pedidosAnt };
}

// ------------------------------------------------------------
// Agregação legada (clientesImportacoes)
// ------------------------------------------------------------
function agregarPeriodosLegado(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx, needGlobal) {
  const mapAt = {};
  const mapAnt = {};
  const mapGlobal = needGlobal ? {} : null;
  const vendedorPorClienteAt = needGlobal ? {} : null;
  let pedidosAt = 0;
  let pedidosAnt = 0;

  const atRange = rangeDoMesDays(mesRefStr, diaRef);
  const antRange = rangeDoMesDays(mesAntStr, diaRef);
  const normCidade = cidadeFiltro ? normalizarNomeCliente(cidadeFiltro) : null;
  const ehTodosVendedores = !vendedorId || vendedorId === 'all';
  const dayCache = new Map();
  function dayOf(s) {
    let v = dayCache.get(s);
    if (v === undefined) { v = isoToDay(s); dayCache.set(s, v); }
    return v;
  }

  const ci = state.clientesImportacoes || [];
  for (let i = 0; i < ci.length; i++) {
    const r = ci[i];
    if (!r || !r.periodoIni) continue;
    if (r.filialId && !filialNoEscopo(r.filialId, ui.escopoAtual)) continue;

    const pIni = r.periodoIni.slice(0, 10);
    const pFim = (r.periodoFim || r.periodoIni).slice(0, 10);
    const pIniDay = dayOf(pIni);
    const pFimDay = dayOf(pFim);
    const totalDias = pFimDay - pIniDay + 1;
    if (totalDias <= 0) continue;

    const ovAt = overlapDias(pIniDay, pFimDay, atRange);
    const ovAnt = overlapDias(pIniDay, pFimDay, antRange);
    if (ovAt <= 0 && ovAnt <= 0) continue;

    const valorBase = r.valor || 0;
    const numComp = r.numCompras || 1;

    const cod = ctx.resolveCodigo(r);
    const k = cod ? 'cod:' + cod : 'norm:' + (r.clienteNorm || '');
    if (!k || k === 'norm:') continue;

    // Filtro de vendedor/cidade para mapAt/mapAnt
    let passaFiltro = true;
    if (!ehTodosVendedores) {
      let vendId = r.vendedor;
      if (!vendId) {
        const c = cod ? ctx.clientesPorCodigo[cod] : null;
        if (c) vendId = c.vendedor;
      }
      if (vendId !== vendedorId) passaFiltro = false;
    } else {
      if (r.vendedor && ctx.adminIds.has(r.vendedor)) passaFiltro = false;
    }

    if (passaFiltro && cidadeFiltro) {
      let cid = r.cidade;
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') {
        const c = cod ? ctx.clientesPorCodigo[cod] : null;
        if (c && c.cidade) cid = c.cidade;
      }
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') cid = CIDADE_FALLBACK;
      if (normalizarNomeCliente(cid) !== normCidade) passaFiltro = false;
    }

    if (passaFiltro) {
      if (ovAt > 0) {
        const prop = totalDias === 1 ? 1 : (ovAt / totalDias);
        mapAt[k] = (mapAt[k] || 0) + valorBase * prop;
        pedidosAt += totalDias === 1 ? numComp : Math.round(numComp * prop);
      }
      if (ovAnt > 0) {
        const prop = totalDias === 1 ? 1 : (ovAnt / totalDias);
        mapAnt[k] = (mapAnt[k] || 0) + valorBase * prop;
        pedidosAnt += totalDias === 1 ? numComp : Math.round(numComp * prop);
      }
    }

    // Global (para detecção de migração) — sem cidade, sem admin, sem null
    if (needGlobal && ovAt > 0 && r.vendedor && !ctx.adminIds.has(r.vendedor)) {
      const prop = totalDias === 1 ? 1 : (ovAt / totalDias);
      mapGlobal[k] = (mapGlobal[k] || 0) + valorBase * prop;
      if (!vendedorPorClienteAt[k]) vendedorPorClienteAt[k] = r.vendedor;
    }
  }

  return {
    mapAt, mapAnt, mapGlobal,
    vendedorPorClienteAt,
    pedidosAt, pedidosAnt,
    fonte: ci.length > 0 ? 'clientesImportacoes' : 'vendasItens'
  };
}

// ------------------------------------------------------------
// Agregação nova (vendas_itens) — preserva vendedor em cada linha
// ------------------------------------------------------------
function agregarPeriodosVendasItens(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx, needGlobal) {
  const mapAt = {};
  const mapAnt = {};
  const mapGlobal = needGlobal ? {} : null;
  const vendedorPorClienteAt = needGlobal ? {} : null;
  let pedidosAt = 0;
  let pedidosAnt = 0;

  const atRange = rangeDoMesDays(mesRefStr, diaRef);
  const antRange = rangeDoMesDays(mesAntStr, diaRef);
  const normCidade = cidadeFiltro ? normalizarNomeCliente(cidadeFiltro) : null;
  const ehTodosVendedores = !vendedorId || vendedorId === 'all';
  const dayCache = new Map();
  function dayOf(s) {
    let v = dayCache.get(s);
    if (v === undefined) { v = isoToDay(s); dayCache.set(s, v); }
    return v;
  }

  const vi = state.vendasItens || [];
  for (let i = 0; i < vi.length; i++) {
    const r = vi[i];
    if (!r || !r.periodoIni) continue;
    if (r.filialId && !filialNoEscopo(r.filialId, ui.escopoAtual)) continue;

    const pIni = r.periodoIni.slice(0, 10);
    const pFim = (r.periodoFim || r.periodoIni).slice(0, 10);
    const pIniDay = dayOf(pIni);
    const pFimDay = dayOf(pFim);
    const totalDias = pFimDay - pIniDay + 1;
    if (totalDias <= 0) continue;

    const ovAt = overlapDias(pIniDay, pFimDay, atRange);
    const ovAnt = overlapDias(pIniDay, pFimDay, antRange);
    if (ovAt <= 0 && ovAnt <= 0) continue;

    const clienteNorm = r.clienteNorm || '';
    if (!clienteNorm) continue;

    let codigo = ctx.normToCodigo ? ctx.normToCodigo[clienteNorm] : null;
    if (!codigo) {
      const ci = ctx.ciPorNorm ? ctx.ciPorNorm[clienteNorm] : null;
      if (ci && ci.codigo) codigo = String(ci.codigo);
    }
    const k = codigo ? 'cod:' + codigo : 'norm:' + clienteNorm;
    if (!k || k === 'norm:') continue;

    // Filtro de cidade (só para mapAt/mapAnt)
    let passaCidade = true;
    if (cidadeFiltro) {
      let cid = null;
      if (codigo && ctx.clientesPorCodigo[codigo] && ctx.clientesPorCodigo[codigo].cidade) {
        cid = ctx.clientesPorCodigo[codigo].cidade;
      }
      if (!cid && ctx.clientesPorNorm[clienteNorm] && ctx.clientesPorNorm[clienteNorm].cidade) {
        cid = ctx.clientesPorNorm[clienteNorm].cidade;
      }
      if (!cid && codigo && ctx.ciPorCodigo[codigo] && ctx.ciPorCodigo[codigo].cidade) {
        cid = ctx.ciPorCodigo[codigo].cidade;
      }
      if (!cid && ctx.ciPorNorm[clienteNorm] && ctx.ciPorNorm[clienteNorm].cidade) {
        cid = ctx.ciPorNorm[clienteNorm].cidade;
      }
      if (!cid || cid === '_' || normalizarNomeCliente(cid) === 'SEM CIDADE') cid = CIDADE_FALLBACK;
      if (normalizarNomeCliente(cid) !== normCidade) passaCidade = false;
    }

    const valorBase = r.valor || 0;
    const vendedor = r.vendedor || null;
    const isAdmin = vendedor && ctx.adminIds.has(vendedor);

    // Filtro de vendedor (paridade com lancamentos)
    let passaVendedor = true;
    if (!ehTodosVendedores) {
      if (vendedor !== vendedorId) passaVendedor = false;
    } else {
      // "Todo o time": exclui admin; null entra (sinaliza vendas sem vendedor, mesma regra do legado)
      if (isAdmin) passaVendedor = false;
    }

    if (passaVendedor && passaCidade) {
      if (ovAt > 0) {
        const prop = totalDias === 1 ? 1 : (ovAt / totalDias);
        mapAt[k] = (mapAt[k] || 0) + valorBase * prop;
      }
      if (ovAnt > 0) {
        const prop = totalDias === 1 ? 1 : (ovAnt / totalDias);
        mapAnt[k] = (mapAnt[k] || 0) + valorBase * prop;
      }
    }

    // Global (só quando needGlobal; ignora cidade; exclui admin e null)
    if (needGlobal && ovAt > 0 && vendedor && !isAdmin) {
      const prop = totalDias === 1 ? 1 : (ovAt / totalDias);
      mapGlobal[k] = (mapGlobal[k] || 0) + valorBase * prop;
      if (!vendedorPorClienteAt[k]) vendedorPorClienteAt[k] = vendedor;
    }
  }

  // Pedidos só são necessários quando há filtro de cidade (sem cidade, vêm de lancamentos).
  if (cidadeFiltro) {
    const ped = somarPedidosImportacoes(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx);
    pedidosAt = ped.pedidosAt;
    pedidosAnt = ped.pedidosAnt;
  }

  return {
    mapAt, mapAnt, mapGlobal,
    vendedorPorClienteAt,
    pedidosAt, pedidosAnt,
    fonte: 'vendasItens'
  };
}

function agregarPeriodos(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx, needGlobal) {
  if (USE_VENDAS_ITENS && state.vendasItens && state.vendasItens.length > 0) {
    return agregarPeriodosVendasItens(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx, needGlobal);
  }
  return agregarPeriodosLegado(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx, needGlobal);
}

// ------------------------------------------------------------
// Soma dos lançamentos em um único passe (at, ant, at completo, ant completo)
// ------------------------------------------------------------
function somaLancamentosUnificado(vendedorId, mesRefStr, mesAntStr, diaRef, adminIds) {
  const prefixoAt = mesRefStr + '-';
  const prefixoAnt = mesAntStr + '-';
  const dateCorteAt = mesRefStr + '-' + String(diaRef).padStart(2, '0');
  const dateCorteAnt = mesAntStr + '-' + String(diaRef).padStart(2, '0');

  let fatAt = 0, pedAt = 0;
  let fatAnt = 0, pedAnt = 0;
  let fatAtComp = 0, pedAtComp = 0;
  let fatAntComp = 0, pedAntComp = 0;

  const ehTodos = !vendedorId || vendedorId === 'all';
  const lancs = state.lancamentos || [];

  for (let i = 0; i < lancs.length; i++) {
    const l = lancs[i];
    const d = l.data;
    if (!d) continue;

    const ehAt = d.indexOf(prefixoAt) === 0;
    const ehAnt = d.indexOf(prefixoAnt) === 0;
    if (!ehAt && !ehAnt) continue;

    if (!filialNoEscopo(l.filialId, ui.escopoAtual)) continue;

    if (ehTodos) {
      if (adminIds.has(l.vendedor)) continue;
    } else if (l.vendedor !== vendedorId) {
      continue;
    }

    const val = l.valor || 0;
    const ped = l.pedidos || 0;

    if (ehAt) {
      fatAtComp += val; pedAtComp += ped;
      if (d <= dateCorteAt) { fatAt += val; pedAt += ped; }
    } else { // ehAnt
      fatAntComp += val; pedAntComp += ped;
      if (d <= dateCorteAnt) { fatAnt += val; pedAnt += ped; }
    }
  }

  return { fatAt, pedAt, fatAnt, pedAnt, fatAtComp, pedAtComp, fatAntComp, pedAntComp };
}

// ------------------------------------------------------------
// Cálculo principal do MoM
// ------------------------------------------------------------
export function calcularDiagnosticoMoM(vendedorId, mesRefStr, cidadeFiltro) {
  if (!mesRefStr) return null;
  if (!vendedorId) vendedorId = 'all';

  const [ano, mes1] = mesRefStr.split('-').map(Number);
  const mesIdx = mes1 - 1;
  const anoAnt = mesIdx === 0 ? ano - 1 : ano;
  const mesAnt1 = mesIdx === 0 ? 12 : mesIdx;
  const mesAntStr = anoAnt + '-' + String(mesAnt1).padStart(2, '0');

  const hoje = new Date();
  const ehMesCorrente = hoje.getFullYear() === ano && (hoje.getMonth() + 1) === mes1;

  const ultimoDiaAt = new Date(ano, mes1, 0).getDate();
  let diaRef = ultimoDiaAt;
  if (ehMesCorrente && hoje.getDate() < ultimoDiaAt) diaRef = hoje.getDate();

  const ctx = buildContext();

  const needGlobal = vendedorId && vendedorId !== 'all';
  const agr = agregarPeriodos(vendedorId, mesRefStr, mesAntStr, diaRef, cidadeFiltro, ctx, needGlobal);

  const mapaAt = agr.mapAt;
  const mapaAnt = agr.mapAnt;
  const globalAt = needGlobal ? (agr.mapGlobal || {}) : mapaAt;
  const vendedorPorClienteAt = agr.vendedorPorClienteAt || null;

  const lanc = somaLancamentosUnificado(vendedorId, mesRefStr, mesAntStr, diaRef, ctx.adminIds);

  let fatAt = 0, pedidosAt = 0;
  let fatAnt = 0, pedidosAnt = 0;
  let fatAtCompleto = 0, fatAntCompleto = 0;
  let pedidosAtCompleto = 0, pedidosAntCompleto = 0;

  if (cidadeFiltro) {
    fatAt = Object.values(mapaAt).reduce((s, v) => s + v, 0);
    fatAnt = Object.values(mapaAnt).reduce((s, v) => s + v, 0);
    pedidosAt = agr.pedidosAt || 0;
    pedidosAnt = agr.pedidosAnt || 0;
    fatAtCompleto = fatAt;
    fatAntCompleto = fatAnt;
    pedidosAtCompleto = pedidosAt;
    pedidosAntCompleto = pedidosAnt;
  } else {
    fatAt = lanc.fatAt;
    pedidosAt = lanc.pedAt;
    fatAnt = lanc.fatAnt;
    pedidosAnt = lanc.pedAnt;
    fatAtCompleto = lanc.fatAtComp;
    fatAntCompleto = lanc.fatAntComp;
    pedidosAtCompleto = lanc.pedAtComp;
    pedidosAntCompleto = lanc.pedAntComp;
  }

  let ajusteErp = 0;
  if (!cidadeFiltro) {
    const somaCliAt = Object.values(mapaAt).reduce((s, v) => s + v, 0);
    const somaCliAnt = Object.values(mapaAnt).reduce((s, v) => s + v, 0);
    const ajusteAt = fatAt - somaCliAt;
    const ajusteAnt = fatAnt - somaCliAnt;
    ajusteErp = ajusteAt - ajusteAnt;
    if (Math.abs(ajusteAt) > 1) mapaAt['__ajuste_erp__'] = ajusteAt;
    if (Math.abs(ajusteAnt) > 1) mapaAnt['__ajuste_erp__'] = ajusteAnt;
  }

  let fatProjetado = fatAt;
  let duTotal = 0, duDec = 0, duFaltam = 0;
  if (ehMesCorrente) {
    duTotal = calcDiasUteisNoMes(ano, mesIdx);
    duDec = calcDiasUteisDecorridos(ano, mesIdx);
    duFaltam = Math.max(0, duTotal - duDec);
    if (duFaltam > 0 && duDec > 0) fatProjetado = (fatAt / duDec) * duTotal;
  }

  let meta = 0;
  if (!cidadeFiltro) {
    if (vendedorId !== 'all') {
      const metaObj = (state.metas || []).find(m => m.vendedorId === vendedorId && m.mes === mesRefStr);
      meta = metaObj ? (metaObj.metaFaturamento || 0) : 0;
    } else {
      meta = (state.metas || []).filter(m => m.mes === mesRefStr).reduce((s, m) => s + (m.metaFaturamento || 0), 0);
    }
  }
  const pctMeta = meta > 0 ? (fatProjetado / meta) * 100 : 0;

  const clienteInfo = (key) => {
    if (key === '__ajuste_erp__') return { nome: 'Ajustes de ERP / Não Mapeados', codigo: null, cidade: null, isAjuste: true };
    if (key.startsWith('cod:')) {
      const val = key.slice(4);
      const c = ctx.clientesPorCodigo[val];
      if (c) return { nome: c.nome, codigo: c.codigo, cidade: c.cidade, primeiraCompra: c.primeiraCompra };
      const ci = ctx.ciPorCodigo[val];
      if (ci) return { nome: ci.nome, codigo: ci.codigo, cidade: ci.cidade, primeiraCompra: null };
    } else if (key.startsWith('norm:')) {
      const val = key.slice(5);
      const c = ctx.clientesPorNorm[val];
      if (c) return { nome: c.nome, codigo: c.codigo, cidade: c.cidade, primeiraCompra: c.primeiraCompra };
      const ci = ctx.ciPorNorm[val];
      if (ci) return { nome: ci.nome, codigo: ci.codigo, cidade: ci.cidade, primeiraCompra: null };
    }
    return { nome: key, codigo: null, cidade: null, primeiraCompra: null };
  };

  const chaves = new Set([...Object.keys(mapaAt), ...Object.keys(mapaAnt)]);
  const perdidos = [], novos = [], cresceram = [], cairam = [];
  const cidadesAt = {}, cidadesAnt = {};
  let impPerdidos = 0, impNovos = 0, impRec = 0;
  let impNovosReais = 0, impReativados = 0;
  let numNovosReais = 0, numReativados = 0;

  const inicioMesRef = mesRefStr + '-01';
  const dataCorte = mesRefStr + '-' + String(diaRef).padStart(2, '0');

  chaves.forEach(k => {
    if (!k) return;
    const vAt = mapaAt[k] || 0;
    const vAnt = mapaAnt[k] || 0;

    if (vAt <= 0 && vAnt <= 0) return;

    const delta = vAt - vAnt;
    const info = clienteInfo(k);
    if (info.isAjuste) { ajusteErp = delta; return; }

    if (delta === 0) return;
    if (Math.abs(delta) < PISO_CLIENTE) return;

    const reg = {
      nome: info.nome,
      codigo: info.codigo,
      cidade: info.cidade,
      valorAtual: vAt,
      valorAnterior: vAnt,
      delta
    };

    const cidInfo = resolveCidadeKey(info.cidade);
    const ck = cidInfo.key;
    reg.cidade = cidInfo.display;

    if (!cidadesAt[ck]) cidadesAt[ck] = { nome: cidInfo.display, valor: 0 };
    cidadesAt[ck].valor += vAt;
    if (!cidadesAnt[ck]) cidadesAnt[ck] = { nome: cidInfo.display, valor: 0 };
    cidadesAnt[ck].valor += vAnt;

    if (vAt > 0 && vAnt <= 0) {
      if (info.primeiraCompra && info.primeiraCompra < inicioMesRef) {
        reg.isRecuperado = true;
        impReativados += vAt;
        numReativados++;
      } else {
        impNovosReais += vAt;
        numNovosReais++;
      }
      novos.push(reg);
      impNovos += vAt;
    } else if (vAt <= 0 && vAnt > 0) {
      reg.isPerdido = true;
      if (vAt < 0) reg.isEstorno = true;

      if (vendedorId && vendedorId !== 'all') {
        const comprouGlobal = globalAt[k] || 0;
        if (comprouGlobal > 0) {
          let outroId = null;
          if (vendedorPorClienteAt && vendedorPorClienteAt[k]) {
            outroId = vendedorPorClienteAt[k];
          } else {
            const codVal = k.startsWith('cod:') ? k.slice(4) : null;
            const normVal = k.startsWith('norm:') ? k.slice(5) : null;
            const ciOutro = (state.clientesImportacoes || []).find(x => {
              const xCod = ctx.resolveCodigo(x);
              const sameCliente = codVal ? xCod === codVal : (x.clienteNorm === normVal);
              if (!sameCliente) return false;
              if (!x.periodoIni || !x.periodoIni.startsWith(mesRefStr)) return false;
              if (x.periodoIni.slice(0, 10) > dataCorte) return false;
              return x.vendedor && x.vendedor !== vendedorId;
            });
            if (ciOutro) outroId = ciOutro.vendedor;
          }
          if (outroId && outroId !== vendedorId) {
            const vOutro = state.vendedores.find(x => x.id === outroId);
            reg.nome = `${reg.nome} (Migrou p/ ${vOutro ? vOutro.nome : 'Outro'})`;
          }
        }
      }
      perdidos.push(reg);
      impPerdidos += delta;
    } else {
      if (delta > 0) cresceram.push(reg);
      else cairam.push(reg);
      impRec += delta;
    }
  });

  perdidos.sort((a, b) => a.delta - b.delta);
  novos.sort((a, b) => b.delta - a.delta);
  cresceram.sort((a, b) => b.delta - a.delta);
  cairam.sort((a, b) => a.delta - b.delta);

  const todasChavesCidade = new Set([...Object.keys(cidadesAt), ...Object.keys(cidadesAnt)]);
  const resumoCidades = [...todasChavesCidade].map(ck => {
    const vAt = (cidadesAt[ck] && cidadesAt[ck].valor) || 0;
    const vAnt = (cidadesAnt[ck] && cidadesAnt[ck].valor) || 0;
    const nome = (cidadesAt[ck] && cidadesAt[ck].nome) || (cidadesAnt[ck] && cidadesAnt[ck].nome) || ck;
    return { nome, valorAtual: vAt, valorAnterior: vAnt, delta: vAt - vAnt };
  }).filter(c => Math.abs(c.delta) >= PISO_CIDADE);

  const cidadesQueda = resumoCidades.filter(c => c.delta < 0).sort((a, b) => a.delta - b.delta);
  const cidadesCrescimento = resumoCidades.filter(c => c.delta > 0).sort((a, b) => b.delta - a.delta);

  const variacaoRS = fatAt - fatAnt;
  const variacaoPct = fatAnt > 0 ? (variacaoRS / fatAnt) * 100 : 0;
  const semBase = fatAntCompleto === 0 && fatAtCompleto === 0;

  let leitura = '';
  if (semBase) {
    leitura = 'Sem base comparativa. Importe o mês anterior para ver a decomposição.';
  } else if (fatAnt === 0) {
    leitura = `Sem vendas no período comparado de ${fmtMes(mesAntStr)}. Realizado em ${fmtMes(mesRefStr)}: ${fmtBRL(fatAt)}.`;
  } else if (variacaoPct > 5) {
    leitura = `Crescimento de ${variacaoPct.toFixed(1)}% (+${fmtBRL(variacaoRS)}) no período comparado.`;
  } else if (variacaoPct < -5) {
    leitura = `Queda de ${Math.abs(variacaoPct).toFixed(1)}% (${fmtBRL(variacaoRS)}) no período comparado.`;
    const causas = [];
    const pReal = perdidos[0];
    if (pReal) causas.push(`perda de ${pReal.nome} (${fmtBRL(pReal.valorAnterior)})`);
    if (pedidosAnt > pedidosAt) causas.push(`${pedidosAnt - pedidosAt} pedido(s) a menos`);
    if (causas.length) leitura += ' Principais causas: ' + causas.join('; ') + '.';
  } else {
    leitura = `Estável (${variacaoPct >= 0 ? '+' : ''}${variacaoPct.toFixed(1)}%) no período comparado.`;
  }

  const alertas = [];
  const entradas = Object.entries(mapaAt).sort((a, b) => b[1] - a[1]);
  if (entradas[0] && entradas[0][0] !== '__ajuste_erp__' && fatAt > 0 && (entradas[0][1] / fatAt) > 0.30) {
    alertas.push({ tipo: 'warning', msg: `Dependência: ${clienteInfo(entradas[0][0]).nome} representa ${((entradas[0][1] / fatAt) * 100).toFixed(0)}% do faturamento.` });
  }
  if (perdidos.length > 0 && Math.abs(impPerdidos) > 1000) {
    alertas.push({ tipo: 'danger', msg: `${perdidos.length} cliente(s) sem compra no período. Perda: ${fmtBRL(Math.abs(impPerdidos))}.`, link: '#mom-perdas' });
  }
  if (meta > 0 && ehMesCorrente) {
    if (pctMeta < 90) alertas.push({ tipo: 'danger', msg: `Risco de não bater meta: projeção em ${pctMeta.toFixed(0)}%.` });
    else if (pctMeta < 100) alertas.push({ tipo: 'warning', msg: `Projeção em ${pctMeta.toFixed(0)}%. Faltam ${fmtBRL(Math.max(0, meta - fatProjetado))}.` });
  }
  if (alertas.length === 0) alertas.push({ tipo: 'success', msg: 'Nenhum gargalo crítico detectado.' });

  return {
    mesRef: mesRefStr,
    mesAnt: mesAntStr,
    diaRef,
    ehMesCorrente,
    semBase,
    totalAt: fatAt,
    totalAnt: fatAnt,
    totalAtCompleto: fatAtCompleto,
    fatAntCompleto,
    pedidosAt,
    pedidosAnt,
    pedidosAtCompleto,
    pedidosAntCompleto,
    variacaoRS,
    variacaoPct,
    fatProjetado,
    duTotal,
    duDec,
    duFaltam,
    meta,
    pctMeta,
    impPerdidos,
    impNovos,
    impRec,
    ajusteErp,
    impNovosReais,
    impReativados,
    numNovosReais,
    numReativados,
    perdidos,
    novos,
    cresceram,
    cairam,
    cidadesQueda,
    cidadesCrescimento,
    leitura,
    alertas,
    fonte: agr.fonte
  };
}

function fmtBRL(v) {
  if (v == null || isNaN(v)) return 'R$ 0,00';
  return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtMes(ym) {
  if (!ym) return '';
  const [a, m] = ym.split('-');
  const nomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return nomes[parseInt(m, 10) - 1] + '/' + a;
}