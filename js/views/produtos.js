// ============================================================
// views/produtos.js — Produtos & Serviços (Inteligência Comercial)
// Fonte: produtos_cadastro (331) + vendas_itens_produto_cliente_mom (324/351)
// ============================================================

import { state, ui, session } from '../state.js';
import {
  fmtBRL, fmtNum, escapeHtml, normalizarNomeCliente,
  isoDate, diffDias, toast, abrirWhatsApp
} from '../utils.js';
import { filialNoEscopo } from '../calc.js';
import { listarMesesComDados } from '../calc_diagnostico.js';
import { abrirModalImportacao331 } from './produtos_import.js';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
               'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const PAGE_SIZE = 50;

const TIPO_LABEL = { servico: 'Serviços', peca: 'Peças', pneu: 'Pneus' };
const TIPO_LABEL_SING = { servico: 'SERVIÇO', peca: 'PEÇA', pneu: 'PNEU' };

const _ui = {
  periodo: null,
  busca: '',
  grupo: '',
  fabricante: '',
  servico: '',
  quick: 'todos',
  sortCol: 'valor',
  sortDir: 'desc',
  page: 1,
  tipoReceita: 'todos'
};

let _dadosAtuais = null;
let _rebuilding = false;

// ------------------------------------------------------------
// Utilidades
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

function dayNum(iso) {
  if (!iso || iso.length < 10) return 0;
  return Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
}

function somarDias(iso, n) {
  if (!iso || iso.length < 10) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '-' + String(dt.getUTCDate()).padStart(2, '0');
}

function fmtDiaMes(iso) {
  if (!iso || iso.length < 10) return iso || '';
  return iso.slice(8, 10) + '/' + iso.slice(5, 7);
}

function inicioDaSemana(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function fatorNoIntervalo(pIni, pFim, intIni, intFim) {
  if (!pIni) return 0;
  const pi = dayNum(pIni);
  const pf = dayNum(pFim || pIni);
  const mi = dayNum(intIni);
  const mf = dayNum(intFim);
  const ini = pi > mi ? pi : mi;
  const fim = pf < mf ? pf : mf;
  if (fim < ini) return 0;
  const total = Math.max(1, pf - pi + 1);
  return (fim - ini + 1) / total;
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
// Geração de listas de períodos
// ------------------------------------------------------------
function gerarMeses() {
  const hj = new Date();
  const meses = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(hj.getFullYear(), hj.getMonth() - i, 1);
    const val = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    meses.push({ val, label: MESES[d.getMonth()] + ' / ' + d.getFullYear() });
  }
  return meses;
}

function gerarTrimestres() {
  const hj = new Date();
  const anoAtual = hj.getFullYear();
  const qAtual = Math.ceil((hj.getMonth() + 1) / 3);
  const qs = [];
  let ano = anoAtual, q = qAtual;
  for (let i = 0; i < 4; i++) {
    qs.push({ val: ano + '-Q' + q, label: 'Q' + q + ' / ' + ano });
    q--;
    if (q < 1) { q = 4; ano--; }
  }
  return qs;
}

function gerarSemestres() {
  const hj = new Date();
  const anoAtual = hj.getFullYear();
  const sAtual = hj.getMonth() < 6 ? 1 : 2;
  const ss = [];
  let ano = anoAtual, s = sAtual;
  for (let i = 0; i < 4; i++) {
    ss.push({ val: ano + '-S' + s, label: s + 'º Semestre / ' + ano });
    if (s === 1) { s = 2; ano--; } else { s = 1; }
  }
  return ss;
}

function gerarSemanas() {
  const hj = new Date();
  const segAtual = inicioDaSemana(hj);
  const semanas = [];
  for (let i = 0; i < 6; i++) {
    const seg = new Date(segAtual);
    seg.setDate(seg.getDate() - i * 7);
    const segIso = isoDate(seg);
    const dom = new Date(seg);
    dom.setDate(dom.getDate() + 6);
    const domIso = isoDate(dom);
    let lbl;
    if (i === 0) lbl = 'Semana atual (' + fmtDiaMes(segIso) + '–' + fmtDiaMes(domIso) + ')';
    else if (i === 1) lbl = 'Semana passada (' + fmtDiaMes(segIso) + '–' + fmtDiaMes(domIso) + ')';
    else lbl = 'Semana ' + fmtDiaMes(segIso) + '–' + fmtDiaMes(domIso);
    semanas.push({ val: 'W:' + segIso, label: lbl });
  }
  return semanas;
}

// ------------------------------------------------------------
// Resolução do período selecionado
// ------------------------------------------------------------
function resolverPeriodoAtual() {
  const p = _ui.periodo;
  if (!p) return null;

  if (p.tipo === 'mes') {
    if (!p.valor) return null;
    const mesRef = p.valor;
    const [a, m] = mesRef.split('-').map(Number);
    if (!a || !m) return null;
    const ultDia = new Date(a, m, 0).getDate();
    const ini = mesRef + '-01';
    const fim = mesRef + '-' + String(ultDia).padStart(2, '0');
    const mesAnt = mesAnterior(mesRef);
    const [aA, mA] = mesAnt.split('-').map(Number);
    const ultDiaA = new Date(aA, mA, 0).getDate();
    return {
      tipo: 'mes',
      valor: mesRef,
      ini, fim,
      label: MESES[m - 1] + ' / ' + a,
      labelCurto: MESES[m - 1].slice(0, 3) + '/' + a,
      rotuloAtual: 'NO MÊS',
      rotuloAnterior: 'MÊS ANTERIOR',
      antIni: mesAnt + '-01',
      antFim: mesAnt + '-' + String(ultDiaA).padStart(2, '0'),
      antLabel: MESES[mA - 1] + ' / ' + aA,
      antLabelCurto: MESES[mA - 1].slice(0, 3) + '/' + aA,
      rotuloNoPeriodo: 'no mês',
      evolucaoTipo: 'mes',
    };
  }
  if (p.tipo === 'trimestre') {
    if (!p.valor) return null;
    const parts = p.valor.split('-Q');
    const ano = parseInt(parts[0], 10);
    const q = parseInt(parts[1], 10);
    if (!ano || !q) return null;
    const mIni = (q - 1) * 3 + 1;
    const mFim = q * 3;
    const ini = ano + '-' + String(mIni).padStart(2, '0') + '-01';
    const ultDia = new Date(ano, mFim, 0).getDate();
    const fim = ano + '-' + String(mFim).padStart(2, '0') + '-' + String(ultDia).padStart(2, '0');
    let antAno = ano, antQ = q - 1;
    if (antQ < 1) { antQ = 4; antAno--; }
    const aMIni = (antQ - 1) * 3 + 1;
    const aMFim = antQ * 3;
    const antIni = antAno + '-' + String(aMIni).padStart(2, '0') + '-01';
    const aUltDia = new Date(antAno, aMFim, 0).getDate();
    const antFim = antAno + '-' + String(aMFim).padStart(2, '0') + '-' + String(aUltDia).padStart(2, '0');
    return {
      tipo: 'trimestre',
      valor: p.valor,
      ini, fim,
      label: 'Q' + q + ' / ' + ano,
      labelCurto: 'Q' + q + '/' + String(ano).slice(2),
      rotuloAtual: 'NO TRIMESTRE',
      rotuloAnterior: 'TRIMESTRE ANTERIOR',
      antIni, antFim,
      antLabel: 'Q' + antQ + ' / ' + antAno,
      antLabelCurto: 'Q' + antQ + '/' + String(antAno).slice(2),
      rotuloNoPeriodo: 'no trimestre',
      evolucaoTipo: 'trimestre',
    };
  }
  if (p.tipo === 'semestre') {
    if (!p.valor) return null;
    const parts = p.valor.split('-S');
    const ano = parseInt(parts[0], 10);
    const s = parseInt(parts[1], 10);
    if (!ano || !s) return null;
    const mIni = s === 1 ? 1 : 7;
    const mFim = s === 1 ? 6 : 12;
    const ini = ano + '-' + String(mIni).padStart(2, '0') + '-01';
    const ultDia = new Date(ano, mFim, 0).getDate();
    const fim = ano + '-' + String(mFim).padStart(2, '0') + '-' + String(ultDia).padStart(2, '0');
    let antAno = ano, antS = s === 1 ? 2 : 1;
    if (s === 1) antAno--;
    const aMIni = antS === 1 ? 1 : 7;
    const aMFim = antS === 1 ? 6 : 12;
    const antIni = antAno + '-' + String(aMIni).padStart(2, '0') + '-01';
    const aUltDia = new Date(antAno, aMFim, 0).getDate();
    const antFim = antAno + '-' + String(aMFim).padStart(2, '0') + '-' + String(aUltDia).padStart(2, '0');
    return {
      tipo: 'semestre',
      valor: p.valor,
      ini, fim,
      label: s + 'º Semestre / ' + ano,
      labelCurto: 'S' + s + '/' + String(ano).slice(2),
      rotuloAtual: 'NO SEMESTRE',
      rotuloAnterior: 'SEMESTRE ANTERIOR',
      antIni, antFim,
      antLabel: antS + 'º Semestre / ' + antAno,
      antLabelCurto: 'S' + antS + '/' + String(antAno).slice(2),
      rotuloNoPeriodo: 'no semestre',
      evolucaoTipo: 'semestre',
    };
  }
  if (p.tipo === 'semana') {
    if (!p.valor) return null;
    const monStr = p.valor.startsWith('W:') ? p.valor.slice(2) : p.valor;
    if (!monStr || monStr.length < 10) return null;
    const ini = monStr;
    const fim = somarDias(ini, 6);
    const antIni = somarDias(ini, -7);
    const antFim = somarDias(ini, -1);
    return {
      tipo: 'semana',
      valor: p.valor,
      ini, fim,
      label: 'Semana ' + fmtDiaMes(ini) + '–' + fmtDiaMes(fim) + ' / ' + ini.slice(0, 4),
      labelCurto: fmtDiaMes(ini) + '–' + fmtDiaMes(fim),
      rotuloAtual: 'NA SEMANA',
      rotuloAnterior: 'SEMANA ANTERIOR',
      antIni, antFim,
      antLabel: 'Semana ' + fmtDiaMes(antIni) + '–' + fmtDiaMes(antFim),
      antLabelCurto: fmtDiaMes(antIni) + '–' + fmtDiaMes(antFim),
      rotuloNoPeriodo: 'na semana',
      evolucaoTipo: 'semana',
    };
  }
  if (p.tipo === 'custom') {
    if (!p.customIni || !p.customFim) return null;
    if (p.customIni > p.customFim) return null;
    const ini = p.customIni;
    const fim = p.customFim;
    const diffDays = diffDias(ini, fim);
    const antFim = somarDias(ini, -1);
    const antIni = somarDias(antFim, -diffDays);
    return {
      tipo: 'custom',
      valor: 'custom',
      ini, fim,
      label: fmtDiaMes(ini) + '/' + ini.slice(0, 4) + ' – ' + fmtDiaMes(fim) + '/' + fim.slice(0, 4),
      labelCurto: fmtDiaMes(ini) + '–' + fmtDiaMes(fim),
      rotuloAtual: 'NO PERÍODO',
      rotuloAnterior: 'PERÍODO ANTERIOR',
      antIni, antFim,
      antLabel: fmtDiaMes(antIni) + '/' + antIni.slice(0, 4) + ' – ' + fmtDiaMes(antFim) + '/' + antFim.slice(0, 4),
      antLabelCurto: fmtDiaMes(antIni) + '–' + fmtDiaMes(antFim),
      rotuloNoPeriodo: 'no período',
      evolucaoTipo: 'mes',
    };
  }
  return null;
}

function gerarBucketsEvolucao(per) {
  const buckets = [];
  if (per.evolucaoTipo === 'semana') {
    for (let i = 7; i >= 0; i--) {
      const seg = somarDias(per.ini, -7 * i);
      const dom = somarDias(seg, 6);
      buckets.push({
        ini: seg, fim: dom,
        _iniDay: dayNum(seg), _fimDay: dayNum(dom),
        label: 'Semana ' + fmtDiaMes(seg) + '–' + fmtDiaMes(dom),
        labelCurto: fmtDiaMes(seg),
      });
    }
    return buckets;
  }
  if (per.evolucaoTipo === 'trimestre') {
    const parts = per.valor.split('-Q');
    let ano = parseInt(parts[0], 10);
    let q = parseInt(parts[1], 10);
    const list = [];
    for (let i = 0; i < 4; i++) {
      list.push({ ano, q });
      q--;
      if (q < 1) { q = 4; ano--; }
    }
    list.reverse();
    list.forEach(({ ano, q }) => {
      const mIni = (q - 1) * 3 + 1;
      const mFim = q * 3;
      const ini = ano + '-' + String(mIni).padStart(2, '0') + '-01';
      const ultDia = new Date(ano, mFim, 0).getDate();
      const fim = ano + '-' + String(mFim).padStart(2, '0') + '-' + String(ultDia).padStart(2, '0');
      buckets.push({
        ini, fim,
        _iniDay: dayNum(ini), _fimDay: dayNum(fim),
        label: 'Q' + q + ' / ' + ano,
        labelCurto: 'Q' + q + '/' + String(ano).slice(2),
      });
    });
    return buckets;
  }
  if (per.evolucaoTipo === 'semestre') {
    const parts = per.valor.split('-S');
    let ano = parseInt(parts[0], 10);
    let s = parseInt(parts[1], 10);
    const list = [];
    for (let i = 0; i < 4; i++) {
      list.push({ ano, s });
      if (s === 1) { s = 2; ano--; } else { s = 1; }
    }
    list.reverse();
    list.forEach(({ ano, s }) => {
      const mIni = s === 1 ? 1 : 7;
      const mFim = s === 1 ? 6 : 12;
      const ini = ano + '-' + String(mIni).padStart(2, '0') + '-01';
      const ultDia = new Date(ano, mFim, 0).getDate();
      const fim = ano + '-' + String(mFim).padStart(2, '0') + '-' + String(ultDia).padStart(2, '0');
      buckets.push({
        ini, fim,
        _iniDay: dayNum(ini), _fimDay: dayNum(fim),
        label: s + 'º Semestre / ' + ano,
        labelCurto: 'S' + s + '/' + String(ano).slice(2),
      });
    });
    return buckets;
  }
  const [ano, mes] = per.fim.split('-').map(Number);
  const list = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ano, mes - 1 - i, 1);
    list.push({ ano: d.getFullYear(), mes: d.getMonth() + 1 });
  }
  list.forEach(({ ano, mes }) => {
    const mk = ano + '-' + String(mes).padStart(2, '0');
    const ultDia = new Date(ano, mes, 0).getDate();
    const ini = mk + '-01';
    const fim = mk + '-' + String(ultDia).padStart(2, '0');
    buckets.push({
      ini, fim,
      _iniDay: dayNum(ini), _fimDay: dayNum(fim),
      label: MESES[mes - 1] + ' / ' + ano,
      labelCurto: MESES[mes - 1].slice(0, 3) + '/' + String(ano).slice(2),
    });
  });
  return buckets;
}

// ------------------------------------------------------------
// CSS injetado (uma vez)
// ------------------------------------------------------------
function garantirEstilosProdutos() {
  if (document.getElementById('produtos-styles')) return;
  const style = document.createElement('style');
  style.id = 'produtos-styles';
  style.textContent = `
    .prod-kpi-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    @media (max-width: 1250px) { .prod-kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 820px)  { .prod-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 520px)  { .prod-kpi-grid { grid-template-columns: 1fr; } }

    .prod-kpi-card { overflow: hidden; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; cursor: pointer; transition: transform .1s, box-shadow .1s; }
    .prod-kpi-card:hover { transform: translateY(-2px); box-shadow: 0 4px 12px rgba(0,0,0,.06); }
    .prod-kpi-card .kpi-header { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .prod-kpi-card .kpi-value { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
    .prod-kpi-card .kpi-hint { font-size: 11px; line-height: 1.3; overflow: hidden; }

    .prod-kpi-money .kpi-value { font-size: clamp(17px, 1.5vw, 22px) !important; line-height: 1.2 !important; white-space: nowrap !important; letter-spacing: -0.3px; }
    .prod-kpi-num .kpi-value { font-size: clamp(20px, 1.7vw, 26px) !important; line-height: 1.15 !important; white-space: nowrap !important; }
    .prod-kpi-top .kpi-value {
      font-size: 14px !important; line-height: 1.3 !important;
      white-space: normal !important; display: -webkit-box;
      -webkit-line-clamp: 2; -webkit-box-orient: vertical;
      overflow: hidden; word-break: break-word; min-height: 2.6em;
    }

    .prod-chip-row { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
    .prod-chip { padding: 5px 10px; border-radius: 999px; border: 1px solid #cbd5e1; background: #fff; font-size: 12px; font-weight: 600; color: #475569; cursor: pointer; white-space: nowrap; }
    .prod-chip:hover { background: #f8fafc; }
    .prod-chip.active { background: #0B0B0B; color: #fff; border-color: #0B0B0B; }
    .prod-chip .cnt { opacity: .75; font-weight: 400; margin-left: 4px; }

    .prod-mix-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; margin-bottom: 16px; }
    @media (max-width: 900px) { .prod-mix-grid { grid-template-columns: 1fr; } }

    .pmix-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; flex-wrap: wrap; }
    .pmix-clear { font-size: 11px; color: #dc2626; background: #fee2e2; border: 1px solid #fecaca; padding: 2px 8px; border-radius: 999px; cursor: pointer; font-weight: 600; }
    .pmix-bar { display: flex; align-items: center; gap: 8px; padding: 6px 8px; font-size: 12px; cursor: pointer; border-radius: 6px; border: 1px solid transparent; transition: background .1s; }
    .pmix-bar:hover { background: #f1f5f9; }
    .pmix-bar.active { background: #0F172A; color: #fff; border-color: #0F172A; }
    .pmix-bar.active .pmix-label, .pmix-bar.active .pmix-pct, .pmix-bar.active .pmix-val { color: #fff !important; }
    .pmix-bar.active .pmix-track { background: rgba(255,255,255,0.25); }
    .pmix-bar.active .pmix-fill { background: #38bdf8; }
    .pmix-label { width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #334155; font-weight: 500; }
    .pmix-track { flex: 1; height: 8px; background: #f1f5f9; border-radius: 4px; overflow: hidden; min-width: 50px; }
    .pmix-fill { height: 100%; background: #0B0B0B; border-radius: 4px; }
    .pmix-pct { width: 50px; text-align: right; font-weight: 600; white-space: nowrap; }
    .pmix-val { width: 92px; text-align: right; color: #64748b; white-space: nowrap; }

    .prod-alert-col { min-width: 0; }
    .prod-alert-item { display: flex; justify-content: space-between; gap: 8px; padding: 6px 4px; border-bottom: 1px solid #f1f5f9; font-size: 12px; cursor: pointer; border-radius: 4px; }
    .prod-alert-item:hover { background: #f8fafc; }
    .prod-alert-item:last-child { border-bottom: none; }
    .prod-alert-item .nome { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #334155; }
    .prod-alert-item .val { font-weight: 600; white-space: nowrap; }

    .prod-table-wrap { overflow-x: auto; }
    .prod-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .prod-table th { text-align: left; padding: 10px 8px; background: #f8fafc; border-bottom: 2px solid #e2e8f0; font-size: 11px; color: #64748b; white-space: nowrap; cursor: pointer; user-select: none; }
    .prod-table th.num, .prod-table td.num { text-align: right; white-space: nowrap; }
    .prod-table td { padding: 9px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .prod-table tbody tr { cursor: pointer; }
    .prod-table tbody tr:hover { background: #f8fafc; }
    .prod-desc { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .prod-sub { font-size: 10px; color: #94a3b8; margin-top: 2px; }
    .prod-pag { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #64748b; flex-wrap: wrap; gap: 8px; }
    .prod-pag-btns { display: flex; gap: 6px; align-items: center; }

    .p360-modal-content { width: 95vw; max-width: 980px; height: 88vh; padding: 0; display: flex; flex-direction: column; overflow: hidden; }
    .p360-header { padding: 14px 20px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .p360-scroll { padding: 16px 20px; overflow-y: auto; overflow-x: hidden; flex: 1; min-width: 0; }
    .p360-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
    .p360-card { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px; min-width: 0; overflow: hidden; }
    .p360-title { font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 10px; text-transform: uppercase; letter-spacing: .3px; }
    .p360-kpi-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 16px; }
    .p360-kpi { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; min-width: 0; overflow: hidden; }
    .p360-kpi .lbl { font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .p360-kpi .vl { font-size: 15px; font-weight: 700; color: #0F172A; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .p360-kpi .sub { font-size: 10px; color: #94a3b8; margin-top: 2px; }

    .p360-item { padding: 8px 0; border-bottom: 1px solid #e2e8f0; font-size: 12px; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 8px; }
    .p360-item:last-child { border-bottom: none; }
    .p360-item .info { min-width: 0; overflow: hidden; }
    .p360-item .nome { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: #1e293b; }
    .p360-item .sub { font-size: 10px; color: #94a3b8; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .p360-item .val { font-weight: 700; white-space: nowrap; color: #0F172A; text-align: right; max-width: 110px; overflow: hidden; text-overflow: ellipsis; }
    .p360-actions { display: flex; gap: 4px; flex-shrink: 0; }
    .p360-btn { border: 1px solid #cbd5e1; background: #fff; border-radius: 5px; padding: 3px 6px; font-size: 11px; cursor: pointer; line-height: 1; }
    .p360-btn:hover { background: #f1f5f9; }

    .p360-evol-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 8px; flex-wrap: wrap; }
    .p360-evol-resumo { font-size: 11px; color: #64748b; font-weight: 500; }
    .p360-evol-bar { display: flex; align-items: flex-end; gap: 8px; padding-top: 4px; overflow: hidden; }
    .p360-evol-col { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 3px; }
    .p360-evol-val { font-size: 10px; font-weight: 600; color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
    .p360-evol-track { width: 100%; max-width: 44px; height: 90px; display: flex; align-items: flex-end; justify-content: center; }
    .p360-evol-fill { width: 100%; background: #0B0B0B; border-radius: 4px 4px 0 0; min-height: 2px; transition: height .2s; }
    .p360-evol-fill.zero { background: #cbd5e1; }
    .p360-evol-lbl { font-size: 10px; color: #64748b; white-space: nowrap; }
    .p360-evol-qtd { font-size: 9px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
    .p360-vazio { padding: 10px; color: #888; font-size: 12px; text-align: center; }

    @media (max-width: 760px) {
      .p360-modal-content { width: 100vw; max-width: 100vw; height: 95vh; border-radius: 12px 12px 0 0; }
      .p360-header { padding: 12px 14px; flex-direction: column; align-items: stretch; }
      .p360-scroll { padding: 12px 14px; }
      .p360-grid { grid-template-columns: 1fr; gap: 12px; }
      .p360-kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .p360-item { grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto auto; }
      .p360-item .info { grid-column: 1; grid-row: 1; }
      .p360-item .val { grid-column: 2; grid-row: 1; }
      .p360-item .p360-actions { grid-column: 1 / -1; grid-row: 2; justify-content: flex-end; }
      .pmix-label { width: 120px; }
      .pmix-val { display: none; }
      .p360-evol-track { max-width: 30px; height: 72px; }
    }
  `;
  document.head.appendChild(style);
}

function getContainer() {
  return document.getElementById('tab-produtos')
    || document.querySelector('[data-tab="produtos"]')
    || document.getElementById('produtos')
    || (() => {
         const k = document.getElementById('produtos-kpis');
         return k ? (k.closest('.tab-content') || k.parentElement) : null;
       })()
    || (() => {
         const d = document.createElement('div');
         d.id = 'tab-produtos';
         d.className = 'tab-content';
         document.body.appendChild(d);
         return d;
       })();
}

function escopoIncluiAutoCenter() {
  return (state.filiais || []).some(f =>
    f.tipo === 'auto_center' && filialNoEscopo(f.id, ui.escopoAtual)
  );
}

// ------------------------------------------------------------
// Carregamento
// ------------------------------------------------------------
async function getCountAtivos(force = false) {
  if (!state._produtosCountAtivos || typeof state._produtosCountAtivos !== 'object') {
    state._produtosCountAtivos = {};
  }
  const key = ui.escopoAtual || 'ALL';
  if (!force && state._produtosCountAtivos[key] != null) return state._produtosCountAtivos[key];

  let q = session.sb
    .from('produtos_cadastro')
    .select('codigo_interno', { count: 'exact', head: true })
    .eq('ativo', true);
  if (!escopoIncluiAutoCenter()) q = q.not('tipo', 'eq', 'servico');

  const { count, error } = await q;
  if (error) throw error;

  state._produtosCountAtivos[key] = count || 0;
  return count || 0;
}

async function getVendasPeriodo(ini, fim, force = false) {
  const key = ini + '|' + fim;
  if (!force && state._produtosCacheVendas && state._produtosCacheVendas[key]) {
    return state._produtosCacheVendas[key];
  }
  if (!state._produtosCacheVendas) state._produtosCacheVendas = {};

  const data = await fetchAllPaginado(() =>
    session.sb
      .from('vendas_itens_produto_cliente_mom')
      .select('filial_id, periodo_ini, periodo_fim, produto_codigo, cliente_norm, vendedor_id, valor, qtd, produto_descricao, tipo_receita')
      .gte('periodo_fim', ini)
      .lte('periodo_ini', fim)
      .order('periodo_ini', { ascending: true })
      .order('periodo_fim', { ascending: true })
      .order('produto_codigo', { ascending: true })
      .order('cliente_norm', { ascending: true })
      .order('vendedor_id', { ascending: true })
      .order('filial_id', { ascending: true })
      .order('tipo_receita', { ascending: true })
  );

  state._produtosCacheVendas[key] = data || [];
  return state._produtosCacheVendas[key];
}

async function getMetaProdutos(codigos, force = false) {
  if (force) state._produtosCacheMeta = {};
  if (!state._produtosCacheMeta) state._produtosCacheMeta = {};

  const cache = state._produtosCacheMeta;
  const faltando = [...new Set(codigos.filter(c => c && !cache[c]))];
  const BATCH = 200;

  for (let i = 0; i < faltando.length; i += BATCH) {
    const lote = faltando.slice(i, i + BATCH);
    const { data, error } = await session.sb
      .from('produtos_cadastro')
      .select('codigo_interno, codigo_fabricante, descricao, unidade, fabricante, grupo, ativo')
      .in('codigo_interno', lote);
    if (error) throw error;
    (data || []).forEach(p => { cache[p.codigo_interno] = p; });
    lote.forEach(c => { if (!cache[c]) cache[c] = null; });
  }

  return cache;
}

// ------------------------------------------------------------
// Render principal
// ------------------------------------------------------------
export async function renderProdutos() {
  garantirEstilosProdutos();
  const container = getContainer();
  container.innerHTML = renderSkeleton();

  try {
    if (!_ui.periodo) {
      const mesesComDados = listarMesesComDados(ui.modoVendedor || null);
      const hj = new Date();
      const mesAtual = hj.getFullYear() + '-' + String(hj.getMonth() + 1).padStart(2, '0');
      const mesInicial = mesesComDados.includes(mesAtual) ? mesAtual : (mesesComDados[0] || mesAtual);
      _ui.periodo = { tipo: 'mes', valor: mesInicial, customIni: '', customFim: '' };
    }
    if (_ui.periodo.tipo === 'custom' && (!_ui.periodo.customIni || !_ui.periodo.customFim)) {
      const hj = new Date();
      _ui.periodo.tipo = 'mes';
      _ui.periodo.valor = hj.getFullYear() + '-' + String(hj.getMonth() + 1).padStart(2, '0');
    }

    const per = resolverPeriodoAtual();
    if (!per) {
      container.innerHTML = renderErro({ message: 'Período inválido. Escolha um período.' });
      return;
    }

    const [vendasAt, vendasAnt, totalAtivos] = await Promise.all([
      getVendasPeriodo(per.ini, per.fim),
      getVendasPeriodo(per.antIni, per.antFim),
      getCountAtivos()
    ]);

    const codigos = new Set();
    vendasAt.forEach(v => { if (v.produto_codigo) codigos.add(v.produto_codigo); });
    vendasAnt.forEach(v => { if (v.produto_codigo) codigos.add(v.produto_codigo); });
    const metaCache = await getMetaProdutos([...codigos]);

    let dados = computeDados(vendasAt, vendasAnt, metaCache, per, totalAtivos, _ui.tipoReceita);
    if (_ui.tipoReceita !== 'todos' && (dados.tiposDisponiveis || []).indexOf(_ui.tipoReceita) < 0) {
      _ui.tipoReceita = 'todos';
      _ui.servico = '';
      dados = computeDados(vendasAt, vendasAnt, metaCache, per, totalAtivos, _ui.tipoReceita);
    }
    _dadosAtuais = dados;

    container.innerHTML = buildHTML(dados, per);
    bindEventos(container, dados, per);
    renderTabela();
  } catch (err) {
    console.error('[Produtos]', err);
    container.innerHTML = renderErro(err);
  }
}

window._renderProdutos = renderProdutos;

async function rebuildFromCache() {
  if (_rebuilding) return;
  _rebuilding = true;
  try {
    const per = resolverPeriodoAtual();
    if (!per) { getContainer().innerHTML = renderErro({ message: 'Período inválido.' }); return; }
    const container = getContainer();
    const [vendasAt, vendasAnt, totalAtivos] = await Promise.all([
      getVendasPeriodo(per.ini, per.fim),
      getVendasPeriodo(per.antIni, per.antFim),
      getCountAtivos()
    ]);
    const codigos = new Set();
    vendasAt.forEach(v => { if (v.produto_codigo) codigos.add(v.produto_codigo); });
    vendasAnt.forEach(v => { if (v.produto_codigo) codigos.add(v.produto_codigo); });
    const metaCache = await getMetaProdutos([...codigos]);
    let dados = computeDados(vendasAt, vendasAnt, metaCache, per, totalAtivos, _ui.tipoReceita);
    if (_ui.tipoReceita !== 'todos' && (dados.tiposDisponiveis || []).indexOf(_ui.tipoReceita) < 0) {
      _ui.tipoReceita = 'todos';
      _ui.servico = '';
      dados = computeDados(vendasAt, vendasAnt, metaCache, per, totalAtivos, _ui.tipoReceita);
    }
    _dadosAtuais = dados;
    container.innerHTML = buildHTML(dados, per);
    bindEventos(container, dados, per);
    renderTabela();
  } catch (err) {
    console.error('[Produtos] rebuild:', err);
  } finally {
    _rebuilding = false;
  }
}

// ------------------------------------------------------------
// Cálculo
// ------------------------------------------------------------
function computeDados(vendasAt, vendasAnt, metaCache, per, totalAtivos, tipoFiltro) {
  const tiposDisp = new Set();
  vendasAt.forEach(v => { if (v.tipo_receita) tiposDisp.add(v.tipo_receita); });
  vendasAnt.forEach(v => { if (v.tipo_receita) tiposDisp.add(v.tipo_receita); });

  const filtrarTipo = (arr) => {
    if (!tipoFiltro || tipoFiltro === 'todos') return arr;
    return arr.filter(v => (v.tipo_receita || 'peca') === tipoFiltro);
  };
  const vAt = filtrarTipo(vendasAt);
  const vAnt = filtrarTipo(vendasAnt);

  const adminIds = ui.incluirAdministrativos
    ? new Set()
    : new Set((state.vendedores || []).filter(v => v.papel === 'administrativo').map(v => v.id));

  const passaFiltro = v => {
    if (!filialNoEscopo(v.filial_id, ui.escopoAtual)) return false;
    const vendId = v.vendedor_id;
    if (ui.modoVendedor && vendId !== ui.modoVendedor) return false;
    if (!ui.incluirAdministrativos && vendId && adminIds.has(vendId)) return false;
    return true;
  };

  const agAt = {};
  const agAnt = {};
  const clientesSet = {};
  const valorPorCliente = {};

  function agrega(linhas, ini, fim, alvo, ehAtual) {
    linhas.forEach(v => {
      if (!passaFiltro(v)) return;
      const f = fatorNoIntervalo(v.periodo_ini, v.periodo_fim, ini, fim);
      if (f <= 0) return;

      const cod = v.produto_codigo || '__SEM_CODIGO__';
      const val = (Number(v.valor) || 0) * f;
      const qtd = (Number(v.qtd) || 0) * f;

      if (!alvo[cod]) alvo[cod] = { valor: 0, qtd: 0, desc: v.produto_descricao || '', tipoReceita: v.tipo_receita || 'peca' };
      alvo[cod].valor += val;
      alvo[cod].qtd += qtd;
      if (!alvo[cod].desc && v.produto_descricao) alvo[cod].desc = v.produto_descricao;
      if (v.tipo_receita) alvo[cod].tipoReceita = v.tipo_receita;

      if (ehAtual) {
        const cli = v.cliente_norm;
        if (cli) {
          if (!clientesSet[cod]) clientesSet[cod] = new Set();
          clientesSet[cod].add(cli);
          if (!valorPorCliente[cod]) valorPorCliente[cod] = {};
          valorPorCliente[cod][cli] = (valorPorCliente[cod][cli] || 0) + val;
        }
      }
    });
  }

  agrega(vAt, per.ini, per.fim, agAt, true);
  agrega(vAnt, per.antIni, per.antFim, agAnt, false);

  const todosCodigos = new Set([...Object.keys(agAt), ...Object.keys(agAnt)]);
  const ranking = [];

  todosCodigos.forEach(cod => {
    const a = agAt[cod] || { valor: 0, qtd: 0, desc: '', tipoReceita: 'peca' };
    const b = agAnt[cod] || { valor: 0, qtd: 0, desc: '' };
    const meta = cod === '__SEM_CODIGO__' ? null : metaCache[cod];

    if (a.valor === 0 && b.valor === 0) return;

    const delta = a.valor - b.valor;
    const deltaPct = b.valor > 0 ? (delta / b.valor) * 100 : null;

    let status = 'estavel';
    if (a.valor <= 0 && b.valor > 0) status = 'parou';
    else if (b.valor <= 0 && a.valor > 0) status = 'novo';
    else if (deltaPct != null && deltaPct >= 10) status = 'cresceu';
    else if (deltaPct != null && deltaPct <= -10) status = 'caiu';

    const tipoReceita = a.tipoReceita || 'peca';

    ranking.push({
      codigo: cod,
      semCadastro: cod === '__SEM_CODIGO__' || !meta,
      codigoFabricante: meta ? meta.codigo_fabricante : null,
      descricao: meta ? meta.descricao : (a.desc || b.desc || '(Sem cadastro 331)'),
      grupo: meta ? (meta.grupo || 'Sem grupo') : 'Sem cadastro 331',
      fabricante: meta ? (meta.fabricante || 'Sem fabricante') : 'Sem cadastro 331',
      unidade: meta ? meta.unidade : '',
      tipoReceita,
      valor: a.valor,
      qtd: a.qtd,
      valorAnt: b.valor,
      delta,
      deltaPct,
      numClientes: clientesSet[cod] ? clientesSet[cod].size : 0,
      status,
      curva: '—',
      pct: 0,
      concentrado: false
    });
  });

  const faturados = ranking.filter(p => p.valor > 0).sort((x, y) => y.valor - x.valor);
  const totalFat = faturados.reduce((s, p) => s + p.valor, 0);
  let acum = 0;
  faturados.forEach(p => {
    p.pct = totalFat > 0 ? (p.valor / totalFat) * 100 : 0;
    acum += p.pct;
    p.curva = acum <= 80 ? 'A' : (acum <= 95 ? 'B' : 'C');
  });

  ranking.forEach(p => {
    if (p.valor < 300) return;
    const mapCli = valorPorCliente[p.codigo];
    if (!mapCli) return;
    const vals = Object.values(mapCli);
    if (vals.length === 0) return;
    const maxV = Math.max(...vals);
    p.concentrado = (maxV / p.valor) >= 0.8;
  });

  const mixGrupo = (tipoFiltro === 'servico')
    ? agruparMix(faturados, 'descricao')
    : agruparMix(faturados, 'grupo');
  const mixFabricante = agruparMix(faturados, 'fabricante');

  const cairam = ranking.filter(p => p.status === 'caiu').sort((a, b) => a.delta - b.delta).slice(0, 8);
  const pararam = ranking.filter(p => p.status === 'parou').sort((a, b) => a.valorAnt - b.valorAnt).slice(0, 8);
  const cresceram = ranking.filter(p => p.status === 'cresceu' || p.status === 'novo').sort((a, b) => b.delta - a.delta).slice(0, 8);
  const concentrados = ranking.filter(p => p.concentrado).sort((a, b) => b.valor - a.valor).slice(0, 8);

  const produtosVendidos = faturados.length;
  const produtosPararam = ranking.filter(p => p.status === 'parou').length;
  const curvaA = faturados.filter(p => p.curva === 'A');
  const topProduto = faturados[0] || null;

  let fatServico = 0, fatPeca = 0, fatPneu = 0;
  faturados.forEach(p => {
    if (p.tipoReceita === 'servico') fatServico += p.valor;
    else if (p.tipoReceita === 'pneu') fatPneu += p.valor;
    else fatPeca += p.valor;
  });

  ranking.sort((a, b) => b.valor - a.valor);

  return {
    per, totalAtivos,
    tiposDisponiveis: [...tiposDisp],
    kpis: {
      faturamento: totalFat,
      qtd: faturados.reduce((s, p) => s + p.qtd, 0),
      produtosVendidos,
      produtosPararam,
      totalAtivos,
      topProduto,
      curvaA,
      fatServico,
      fatPeca,
      fatPneu,
      fatProduto: fatPeca + fatPneu
    },
    ranking,
    mixGrupo,
    mixFabricante,
    alertas: { cairam, pararam, cresceram, concentrados }
  };
}

function agruparMix(lista, campo) {
  const mapa = {};
  lista.forEach(p => {
    if (p.valor <= 0) return;
    const k = p[campo] || 'Sem ' + campo;
    if (!mapa[k]) mapa[k] = { nome: k, valor: 0, qtd: 0, itens: 0 };
    mapa[k].valor += p.valor;
    mapa[k].qtd += p.qtd;
    mapa[k].itens++;
  });
  const arr = Object.values(mapa);
  const total = arr.reduce((s, x) => s + x.valor, 0);
  arr.forEach(x => { x.pct = total > 0 ? (x.valor / total) * 100 : 0; });
  arr.sort((a, b) => b.valor - a.valor);
  return arr.slice(0, 10);
}

// ------------------------------------------------------------
// HTML
// ------------------------------------------------------------
function renderSkeleton() {
  const h1 = escopoIncluiAutoCenter() ? 'Produtos & Serviços' : 'Produtos';
  return `
    <h1 style="font-size:22px; margin:0 0 4px;">${h1}</h1>
    <p style="color:#64748b; font-size:13px; margin:0 0 16px;">Análise comercial — base do relatório 331 + vendas 324.</p>
    <div class="prod-kpi-grid">
      ${'<div class="kpi-card"><div class="skeleton skeleton-text" style="width:60%;height:11px;margin-bottom:14px;"></div><div class="skeleton" style="height:32px;width:75%;border-radius:4px;"></div></div>'.repeat(5)}
    </div>
    <div class="card-painel"><div class="skeleton skeleton-box" style="height:240px;border-radius:6px;"></div></div>
  `;
}

function renderErro(err) {
  const msg = err?.message || 'Erro desconhecido';
  return `
    <h1 style="font-size:22px; margin:0 0 4px;">Produtos</h1>
    <div class="card-painel" style="padding:24px; margin-top:16px; text-align:center;">
      <div style="font-size:15px; font-weight:600; color:var(--af-vermelho); margin-bottom:8px;">Erro ao carregar Produtos</div>
      <div style="font-size:12px; color:#64748b;">${escapeHtml(msg)}</div>
    </div>
  `;
}

function buildPeriodoSelect(per) {
  const meses = gerarMeses();
  const trims = gerarTrimestres();
  const sems = gerarSemestres();
  const semanas = gerarSemanas();

  const selectedVal = per.tipo === 'custom' ? 'custom' : (per.tipo + ':' + per.valor);

  let opts = '';
  opts += '<optgroup label="Meses">';
  meses.forEach(m => {
    const v = 'mes:' + m.val;
    opts += `<option value="${v}" ${selectedVal === v ? 'selected' : ''}>${escapeHtml(m.label)}</option>`;
  });
  opts += '</optgroup>';

  opts += '<optgroup label="Trimestres">';
  trims.forEach(t => {
    const v = 'trimestre:' + t.val;
    opts += `<option value="${v}" ${selectedVal === v ? 'selected' : ''}>${escapeHtml(t.label)}</option>`;
  });
  opts += '</optgroup>';

  opts += '<optgroup label="Semestres">';
  sems.forEach(s => {
    const v = 'semestre:' + s.val;
    opts += `<option value="${v}" ${selectedVal === v ? 'selected' : ''}>${escapeHtml(s.label)}</option>`;
  });
  opts += '</optgroup>';

  opts += '<optgroup label="Semanas">';
  semanas.forEach(s => {
    const v = 'semana:' + s.val;
    opts += `<option value="${v}" ${selectedVal === v ? 'selected' : ''}>${escapeHtml(s.label)}</option>`;
  });
  opts += '</optgroup>';

  opts += '<optgroup label="Outro">';
  opts += `<option value="custom" ${selectedVal === 'custom' ? 'selected' : ''}>📅 Período personalizado…</option>`;
  opts += '</optgroup>';

  return `<select id="prod-periodo" style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px; min-width:220px;">${opts}</select>`;
}

function buildHTML(d, per) {
  const k = d.kpis;
  const tipoAtual = _ui.tipoReceita;
  const h1 = escopoIncluiAutoCenter() ? 'Produtos & Serviços' : 'Produtos';

  const topDesc = k.topProduto ? k.topProduto.descricao : '—';
  const topVal = k.topProduto ? fmtBRL(k.topProduto.valor) : '—';
  const topPct = k.topProduto ? k.topProduto.pct.toFixed(1) + '% do total' : '';
  const pctCurvaA = k.produtosVendidos > 0 ? ((k.curvaA.length / k.produtosVendidos) * 100).toFixed(0) : 0;

  const tipoSufixo = tipoAtual === 'todos' ? '' : ('EM ' + (TIPO_LABEL_SING[tipoAtual] || tipoAtual.toUpperCase()));
  const labelFat = tipoAtual === 'todos' ? `FATURAMENTO ${per.rotuloAtual}` : `FATURAMENTO ${tipoSufixo}`;
  const labelVend = tipoAtual === 'todos' ? `VENDIDOS ${per.rotuloAtual}` : `VENDIDOS ${tipoSufixo}`;
  const labelTop = tipoAtual === 'todos' ? 'TOP PRODUTO' : ('TOP ' + (TIPO_LABEL_SING[tipoAtual] || 'PRODUTO'));

  let hintFat;
  if (tipoAtual === 'todos' && escopoIncluiAutoCenter() && (k.fatServico > 0 || k.fatProduto > 0)) {
    const partes = [];
    if (k.fatServico > 0) partes.push('Serv. ' + fmtBRL(k.fatServico));
    if (k.fatProduto > 0) partes.push('Prod. ' + fmtBRL(k.fatProduto));
    hintFat = partes.join(' · ');
  } else {
    hintFat = `${fmtNum(k.qtd, 0)} un. · ${escapeHtml(per.label)}`;
  }

  const mixGrupoTitulo = tipoAtual === 'servico' ? 'Mix por Serviço' : 'Mix por Grupo (Família)';
  const mixGrupoCampo = tipoAtual === 'servico' ? 'servico' : 'grupo';
  const mostrarMixFabricante = tipoAtual !== 'servico';

  const mixGridStyle = mostrarMixFabricante ? '' : 'grid-template-columns:1fr;';

  return `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px; gap:12px; flex-wrap:wrap;">
      <div>
        <h1 style="font-size:22px; margin:0;">${h1}</h1>
        <p style="color:#64748b; font-size:13px; margin:4px 0 0;">Análise comercial — base do relatório 331 + vendas 324.</p>
      </div>
      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
        <button class="btn btn-primary" id="prod-btn-import">📥 Importar 331</button>
        ${buildPeriodoSelect(per)}
        <button class="btn btn-sm" id="prod-refresh" title="Atualizar dados">🔄</button>
      </div>
    </div>

    <div id="prod-custom-panel" style="display:${per.tipo === 'custom' ? 'flex' : 'none'}; gap:8px; align-items:center; margin-bottom:12px; flex-wrap:wrap; padding:10px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px;">
      <span style="font-size:12px; font-weight:600; color:#64748b;">Período personalizado:</span>
      <input type="date" id="prod-custom-ini" value="${escapeHtml(_ui.periodo?.customIni || '')}" style="padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
      <span style="color:#94a3b8;">até</span>
      <input type="date" id="prod-custom-fim" value="${escapeHtml(_ui.periodo?.customFim || '')}" style="padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
      <button class="btn btn-sm btn-primary" id="prod-custom-aplicar">Aplicar</button>
    </div>

    <div class="prod-kpi-grid">
      <div class="kpi-card prod-kpi-card prod-kpi-money" data-kpi="todos" title="Ver todos os itens ${escapeHtml(per.rotuloNoPeriodo)}">
        <div class="kpi-header">${labelFat}</div>
        <div class="kpi-value">${fmtBRL(k.faturamento)}</div>
        <div class="kpi-hint">${hintFat}</div>
      </div>
      <div class="kpi-card prod-kpi-card prod-kpi-num" data-kpi="todos" title="Itens com venda ${escapeHtml(per.rotuloNoPeriodo)}">
        <div class="kpi-header">${labelVend}</div>
        <div class="kpi-value">${fmtNum(k.produtosVendidos, 0)}</div>
        <div class="kpi-hint">de ${fmtNum(k.totalAtivos, 0)} ativos no 331</div>
      </div>
      <div class="kpi-card prod-kpi-card prod-kpi-top" data-kpi="top" title="Clique para abrir o ${labelTop.toLowerCase()}">
        <div class="kpi-header">${labelTop}</div>
        <div class="kpi-value">${escapeHtml(topDesc)}</div>
        <div class="kpi-hint">${topVal} · ${topPct}</div>
      </div>
      <div class="kpi-card prod-kpi-card prod-kpi-num" data-kpi="curvaA" title="Clique para filtrar a Curva A">
        <div class="kpi-header">CURVA A (80% DA RECEITA)</div>
        <div class="kpi-value" style="color:var(--af-verde) !important;">${fmtNum(k.curvaA.length, 0)}</div>
        <div class="kpi-hint">${pctCurvaA}% do mix vendido · clique p/ filtrar</div>
      </div>
      <div class="kpi-card prod-kpi-card prod-kpi-num" data-kpi="parou" title="Clique para ver quem parou de vender">
        <div class="kpi-header">PARARAM DE VENDER</div>
        <div class="kpi-value" style="color:var(--af-vermelho) !important;">${fmtNum(k.produtosPararam, 0)}</div>
        <div class="kpi-hint">Faturavam em ${escapeHtml(per.antLabelCurto)} e zeraram</div>
      </div>
    </div>

    <div class="prod-mix-grid" style="${mixGridStyle}">
      <div class="card-painel" style="padding:14px 16px; min-width:0;">
        <div class="pmix-head">
          <h3 style="font-size:14px; margin:0;">${mixGrupoTitulo}</h3>
          <span id="mix-grupo-status" style="font-size:11px; color:#94a3b8;">clique para filtrar</span>
        </div>
        <div id="prod-mix-grupo">${renderMixHtml(d.mixGrupo, mixGrupoCampo)}</div>
      </div>
      ${mostrarMixFabricante ? `
      <div class="card-painel" style="padding:14px 16px; min-width:0;">
        <div class="pmix-head">
          <h3 style="font-size:14px; margin:0;">Mix por Fabricante</h3>
          <span id="mix-fabricante-status" style="font-size:11px; color:#94a3b8;">clique para filtrar</span>
        </div>
        <div id="prod-mix-fabricante">${renderMixHtml(d.mixFabricante, 'fabricante')}</div>
      </div>` : ''}
    </div>

    <div class="card-painel" style="padding:14px 16px; margin-bottom:18px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <h3 style="font-size:14px; margin:0;">Alertas de Mix</h3>
        <span style="font-size:11px; color:#94a3b8;">clique em um item para abrir o ${tipoAtual === 'servico' ? 'Serviço 360' : 'Produto 360'}</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:16px;">
        ${renderAlertaCol('🔻 Cairam ' + per.rotuloNoPeriodo, d.alertas.cairam, 'var(--af-vermelho)', p => fmtBRL(Math.abs(p.delta)))}
        ${renderAlertaCol('⛔ Pararam de vender', d.alertas.pararam, 'var(--af-vermelho)', p => fmtBRL(p.valorAnt))}
        ${renderAlertaCol('🚀 Cresceram', d.alertas.cresceram, 'var(--af-verde)', p => '+' + fmtBRL(p.delta))}
        ${renderAlertaCol('⚠ Concentrados (1 cliente)', d.alertas.concentrados, 'var(--af-amarelo)', p => fmtBRL(p.valor))}
      </div>
    </div>

    <div class="card-painel" id="prod-ranking-card">
      <div style="padding:14px 16px; border-bottom:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <h3 style="font-size:15px; margin:0;">Ranking Comercial de ${tipoAtual === 'servico' ? 'Serviços' : (tipoAtual === 'peca' ? 'Peças' : (tipoAtual === 'pneu' ? 'Pneus' : 'Produtos'))}</h3>
        <span id="prod-count" style="font-size:12px; color:#64748b;"></span>
      </div>

      <div style="padding:12px 16px 8px;">
        <div class="prod-chip-row" id="prod-tipo-chips" style="display:none;"></div>
        <div class="prod-chip-row" id="prod-chips"></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input id="prod-busca" placeholder="Buscar código, código do fabricante ou descrição..." value="${escapeHtml(_ui.busca)}" style="flex:1; min-width:200px; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
          <select id="prod-filtro-grupo" style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px; max-width:220px;">
            <option value="">Todos os grupos</option>
            ${[...new Set(d.ranking.map(p => p.grupo).filter(Boolean))].sort().map(g =>
              `<option value="${escapeHtml(g)}" ${_ui.grupo === g ? 'selected' : ''}>${escapeHtml(g)}</option>`
            ).join('')}
          </select>
          <select id="prod-filtro-fabricante" style="padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px; max-width:220px;">
            <option value="">Todos os fabricantes</option>
            ${[...new Set(d.ranking.map(p => p.fabricante).filter(Boolean))].sort().map(f =>
              `<option value="${escapeHtml(f)}" ${_ui.fabricante === f ? 'selected' : ''}>${escapeHtml(f)}</option>`
            ).join('')}
          </select>
          <button class="btn btn-sm" id="prod-limpar" title="Limpar filtros" style="display:none;">✕ Limpar filtros</button>
        </div>
        <div id="prod-filtros-ativos" style="font-size:11px; color:#64748b; margin-top:8px; min-height:16px;"></div>
      </div>

      <div class="prod-table-wrap">
        <table class="prod-table">
          <thead>
            <tr>
              <th data-sort="curva" style="width:56px;">CURVA</th>
              <th data-sort="codigo">CÓDIGO</th>
              <th data-sort="descricao">DESCRIÇÃO</th>
              <th data-sort="grupo">GRUPO</th>
              <th data-sort="fabricante">FABRICANTE</th>
              <th data-sort="qtd" class="num">QTD</th>
              <th data-sort="valor" class="num">FATURAMENTO</th>
              <th data-sort="numClientes" class="num">CLIENTES</th>
              <th data-sort="deltaPct" class="num">VARIAÇÃO</th>
              <th data-sort="status">STATUS</th>
            </tr>
          </thead>
          <tbody id="prod-tbody"></tbody>
        </table>
      </div>
      <div class="prod-pag" id="prod-pag-top"></div>
      <div class="prod-pag" id="prod-pag-bottom" style="border-top:1px solid #f1f5f9;"></div>
    </div>
  `;
}

function renderMixHtml(arr, campo) {
  if (!arr || arr.length === 0) return '<div class="p360-vazio">Sem dados no período.</div>';
  const max = arr[0].valor || 1;
  return arr.map(x => {
    const w = (x.valor / max) * 100;
    let ativo = false;
    if (campo === 'grupo') ativo = _ui.grupo === x.nome;
    else if (campo === 'fabricante') ativo = _ui.fabricante === x.nome;
    else if (campo === 'servico') ativo = _ui.servico === x.nome;
    return `
      <div class="pmix-bar ${ativo ? 'active' : ''}"
           data-mix-campo="${campo}"
           data-mix-valor="${escapeHtml(x.nome)}"
           title="Clique para filtrar por ${escapeHtml(x.nome)}">
        <div class="pmix-label">${ativo ? '✓ ' : ''}${escapeHtml(x.nome)}</div>
        <div class="pmix-track"><div class="pmix-fill" style="width:${w}%"></div></div>
        <div class="pmix-pct">${x.pct.toFixed(1)}%</div>
        <div class="pmix-val">${fmtBRL(x.valor)}</div>
      </div>
    `;
  }).join('');
}

function renderAlertaCol(titulo, lista, cor, fmtValor) {
  if (!lista || lista.length === 0) {
    return `<div class="prod-alert-col"><div style="font-size:12px; font-weight:700; color:${cor}; margin-bottom:6px;">${titulo}</div><div style="font-size:12px; color:#94a3b8; padding:4px;">Nada no período.</div></div>`;
  }
  return `
    <div class="prod-alert-col">
      <div style="font-size:12px; font-weight:700; color:${cor}; margin-bottom:6px;">${titulo} <span style="font-weight:400; color:#94a3b8;">(${lista.length})</span></div>
      ${lista.map(p => `
        <div class="prod-alert-item" data-open-prod="${escapeHtml(p.codigo)}">
          <div class="nome" title="${escapeHtml(p.descricao)}">${escapeHtml(p.descricao)}</div>
          <div class="val" style="color:${cor};">${fmtValor(p)}</div>
        </div>
      `).join('')}
    </div>
  `;
}

// ------------------------------------------------------------
// Filtros, chips, ordenação e paginação
// ------------------------------------------------------------
const CHIPS = [
  { id: 'todos', label: 'Todos' },
  { id: 'curvaA', label: 'Curva A' },
  { id: 'top50', label: 'Top 50' },
  { id: 'cresceu', label: 'Cresceram' },
  { id: 'caiu', label: 'Cairam' },
  { id: 'parou', label: 'Pararam' },
  { id: 'novo', label: 'Novos' },
  { id: 'concentrado', label: 'Concentrados' },
  { id: 'multicliente', label: '2+ clientes' }
];

function passaBase(p) {
  if (_ui.grupo && p.grupo !== _ui.grupo) return false;
  if (_ui.fabricante && p.fabricante !== _ui.fabricante) return false;
  if (_ui.servico && p.descricao !== _ui.servico) return false;
  if (_ui.busca) {
    const busca = _ui.busca.trim().toLowerCase();
    const alvo = (p.codigo + ' ' + (p.codigoFabricante || '') + ' ' + p.descricao).toLowerCase();
    if (!alvo.includes(busca)) return false;
  }
  return true;
}

function passaChip(p, chipId) {
  switch (chipId) {
    case 'curvaA': return p.curva === 'A';
    case 'cresceu': return p.status === 'cresceu';
    case 'caiu': return p.status === 'caiu';
    case 'parou': return p.status === 'parou';
    case 'novo': return p.status === 'novo';
    case 'concentrado': return p.concentrado;
    case 'multicliente': return p.numClientes >= 2;
    default: return true;
  }
}

function getListaFiltrada() {
  const d = _dadosAtuais;
  if (!d) return [];

  let lista = d.ranking.filter(p => {
    if (!passaBase(p)) return false;
    if (_ui.quick === 'top50') return true;
    return passaChip(p, _ui.quick);
  });

  if (_ui.quick === 'top50') {
    lista = lista.slice().sort((a, b) => b.valor - a.valor).slice(0, 50);
  }

  const col = _ui.sortCol || 'valor';
  const dir = _ui.sortDir === 'asc' ? 1 : -1;
  const statusPeso = { cresceu: 5, novo: 4, estavel: 3, caiu: 2, parou: 1 };
  const curvaPeso = { A: 3, B: 2, C: 1, '—': 0 };

  lista = lista.slice().sort((a, b) => {
    let va = a[col], vb = b[col];
    if (col === 'curva') { va = curvaPeso[va] || 0; vb = curvaPeso[vb] || 0; }
    else if (col === 'status') { va = statusPeso[va] || 0; vb = statusPeso[vb] || 0; }
    else if (['descricao', 'grupo', 'fabricante', 'codigo'].includes(col)) {
      return String(va || '').toLowerCase().localeCompare(String(vb || '').toLowerCase()) * dir;
    } else {
      if (va == null) va = -Infinity;
      if (vb == null) vb = -Infinity;
      if (va === vb) return 0;
      return (va - vb) * dir;
    }
    return (va - vb) * dir;
  });

  return lista;
}

function renderTabela() {
  const d = _dadosAtuais;
  if (!d) return;

  // Chips de tipo de receita (só aparecem quando há mais de um tipo disponível)
  const tipoChipsEl = document.getElementById('prod-tipo-chips');
  if (tipoChipsEl) {
    const tipos = d.tiposDisponiveis || [];
    if (tipos.length > 1) {
      tipoChipsEl.style.display = 'flex';
      const itens = [{ v: 'todos', label: 'Tudo' }].concat(tipos.map(t => ({ v: t, label: TIPO_LABEL[t] || t })));
      tipoChipsEl.innerHTML = itens.map(it => {
        const ativo = _ui.tipoReceita === it.v ? 'active' : '';
        return `<button class="prod-chip ${ativo}" data-tipo-chip="${it.v}">${it.label}</button>`;
      }).join('');
      tipoChipsEl.querySelectorAll('[data-tipo-chip]').forEach(btn => {
        btn.onclick = () => {
          const novo = btn.dataset.tipoChip;
          if (_ui.tipoReceita === novo) return;
          _ui.tipoReceita = novo;
          _ui.page = 1;
          _ui.servico = '';
          rebuildFromCache();
        };
      });
    } else {
      tipoChipsEl.style.display = 'none';
      tipoChipsEl.innerHTML = '';
    }
  }

  const chipsEl = document.getElementById('prod-chips');
  if (chipsEl) {
    const baseFiltrada = d.ranking.filter(passaBase);
    const contagens = {
      todos: baseFiltrada.length,
      curvaA: baseFiltrada.filter(p => p.curva === 'A').length,
      cresceu: baseFiltrada.filter(p => p.status === 'cresceu').length,
      caiu: baseFiltrada.filter(p => p.status === 'caiu').length,
      parou: baseFiltrada.filter(p => p.status === 'parou').length,
      novo: baseFiltrada.filter(p => p.status === 'novo').length,
      concentrado: baseFiltrada.filter(p => p.concentrado).length,
      multicliente: baseFiltrada.filter(p => p.numClientes >= 2).length
    };
    chipsEl.innerHTML = CHIPS.map(c => {
      const ativo = _ui.quick === c.id ? 'active' : '';
      const cnt = c.id === 'top50' ? '' : `<span class="cnt">${contagens[c.id] != null ? contagens[c.id] : ''}</span>`;
      return `<button class="prod-chip ${ativo}" data-chip="${c.id}">${c.label}${cnt}</button>`;
    }).join('');
    chipsEl.querySelectorAll('[data-chip]').forEach(btn => {
      btn.onclick = () => {
        _ui.quick = btn.dataset.chip;
        _ui.page = 1;
        renderTabela();
      };
    });
  }

  const lista = getListaFiltrada();
  const total = lista.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (_ui.page > totalPages) _ui.page = totalPages;
  const startIdx = (_ui.page - 1) * PAGE_SIZE;
  const pageRows = lista.slice(startIdx, startIdx + PAGE_SIZE);

  const countEl = document.getElementById('prod-count');
  if (countEl) countEl.textContent = total === 1 ? '1 produto' : `${fmtNum(total, 0)} produtos`;

  const ativosEl = document.getElementById('prod-filtros-ativos');
  const limparBtn = document.getElementById('prod-limpar');
  if (ativosEl) {
    const partes = [];
    if (_ui.tipoReceita && _ui.tipoReceita !== 'todos') partes.push('Tipo: ' + (TIPO_LABEL[_ui.tipoReceita] || _ui.tipoReceita));
    if (_ui.quick !== 'todos') {
      const chip = CHIPS.find(c => c.id === _ui.quick);
      if (chip) partes.push('Filtro: ' + chip.label);
    }
    if (_ui.grupo) partes.push('Grupo: ' + _ui.grupo);
    if (_ui.fabricante) partes.push('Fabricante: ' + _ui.fabricante);
    if (_ui.servico) partes.push('Serviço: ' + _ui.servico);
    if (_ui.busca) partes.push('Busca: "' + _ui.busca + '"');
    ativosEl.textContent = partes.length ? partes.join(' · ') : '';
    if (limparBtn) limparBtn.style.display = partes.length ? 'inline-block' : 'none';
  }

  const tbody = document.getElementById('prod-tbody');
  if (!tbody) return;

  if (pageRows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:28px; color:#94a3b8;">Nenhum item encontrado com esses filtros.</td></tr>';
  } else {
    tbody.innerHTML = pageRows.map(p => {
      const corCurva = p.curva === 'A' ? 'var(--af-verde)' : p.curva === 'B' ? 'var(--af-amarelo)' : '#94a3b8';
      let badge = '';
      if (p.status === 'cresceu') badge = '<span class="badge ok">▲ Cresceu</span>';
      else if (p.status === 'caiu') badge = '<span class="badge danger">▼ Caiu</span>';
      else if (p.status === 'parou') badge = '<span class="badge danger">Parou</span>';
      else if (p.status === 'novo') badge = '<span class="badge" style="background:#E0E7FF;color:#3730A3;">✨ Novo</span>';
      else badge = '<span class="badge neutral">Estável</span>';

      let varHtml = '<span style="color:#94a3b8;">—</span>';
      if (p.deltaPct != null) {
        const cor = p.deltaPct >= 0 ? 'var(--af-verde)' : 'var(--af-vermelho)';
        varHtml = `<span style="color:${cor}; font-weight:600;">${p.deltaPct >= 0 ? '▲' : '▼'} ${Math.abs(p.deltaPct).toFixed(1)}%</span>`;
      } else if (p.valor > 0 && p.valorAnt === 0) {
        varHtml = '<span style="color:#3730A3; font-weight:600;">Novo</span>';
      }

      const semCadastroTag = p.semCadastro
        ? ' <span class="badge" style="background:#FEE2E2;color:#991b1b;font-size:9px;">Sem cadastro 331</span>'
        : '';
      const codFabSub = p.codigoFabricante
        ? `<div class="prod-sub" title="Código de fabricante">Fab: ${escapeHtml(p.codigoFabricante)}</div>`
        : '';

      const clientesCell = p.numClientes > 0
        ? `${p.numClientes}${p.concentrado ? ' <span title="Concentrado em 1 cliente" style="color:var(--af-amarelo);">⚠</span>' : ''}`
        : '—';

      const fabDisplay = p.tipoReceita === 'servico' ? '—' : escapeHtml(p.fabricante);

      return `
        <tr data-codigo="${escapeHtml(p.codigo)}">
          <td><span class="badge" style="background:${corCurva}15;color:${corCurva};border:1px solid ${corCurva}40;font-weight:700;">${p.curva}</span></td>
          <td>
            <strong>${escapeHtml(p.codigo)}</strong>
            ${codFabSub}
          </td>
          <td><div class="prod-desc" title="${escapeHtml(p.descricao)}">${escapeHtml(p.descricao)}${semCadastroTag}</div></td>
          <td style="font-size:11px; color:#64748b;">${escapeHtml(p.grupo)}</td>
          <td style="font-size:11px; color:#64748b;">${fabDisplay}</td>
          <td class="num">${p.qtd > 0 ? fmtNum(p.qtd, 0) : '—'}</td>
          <td class="num"><strong>${p.valor > 0 ? fmtBRL(p.valor) : 'R$ 0,00'}</strong></td>
          <td class="num">${clientesCell}</td>
          <td class="num">${varHtml}</td>
          <td>${badge}</td>
        </tr>
      `;
    }).join('');
  }

  const resumoPag = total === 0 ? '' : `<div>Mostrando <strong>${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, total)}</strong> de <strong>${fmtNum(total, 0)}</strong></div>`;
  const botoesPag = total <= PAGE_SIZE ? '' : `
    <div class="prod-pag-btns">
      <button class="btn btn-sm" id="prod-prev" ${_ui.page <= 1 ? 'disabled' : ''}>‹ Anterior</button>
      <span>Página ${_ui.page} de ${totalPages}</span>
      <button class="btn btn-sm" id="prod-next" ${_ui.page >= totalPages ? 'disabled' : ''}>Próxima ›</button>
    </div>
  `;
  const pagHtml = total === 0 ? '' : `${resumoPag}${botoesPag}`;

  const pagTop = document.getElementById('prod-pag-top');
  const pagBot = document.getElementById('prod-pag-bottom');
  if (pagTop) pagTop.innerHTML = (total > PAGE_SIZE) ? pagHtml : '';
  if (pagBot) pagBot.innerHTML = pagHtml;

  ['prod-prev', 'prod-next'].forEach(id => {
    document.querySelectorAll('#' + id).forEach(btn => {
      btn.onclick = () => {
        if (id === 'prod-prev' && _ui.page > 1) _ui.page--;
        if (id === 'prod-next' && _ui.page < totalPages) _ui.page++;
        renderTabela();
      };
    });
  });

  document.querySelectorAll('.prod-table th[data-sort]').forEach(th => {
    const base = th.textContent.replace(/[▲▼]\s*$/, '').trim();
    th.textContent = base + (th.dataset.sort === _ui.sortCol ? (_ui.sortDir === 'asc' ? ' ▲' : ' ▼') : '');
  });

  atualizarMixAtivo();
}

function atualizarMixAtivo() {
  const container = getContainer();
  container.querySelectorAll('[data-mix-campo]').forEach(el => {
    const campo = el.dataset.mixCampo;
    const valor = el.dataset.mixValor;
    let ativo = false;
    if (campo === 'grupo') ativo = _ui.grupo === valor;
    else if (campo === 'fabricante') ativo = _ui.fabricante === valor;
    else if (campo === 'servico') ativo = _ui.servico === valor;
    el.classList.toggle('active', ativo);
    const lbl = el.querySelector('.pmix-label');
    if (lbl) {
      const base = lbl.textContent.replace(/^✓\s*/, '');
      lbl.textContent = ativo ? ('✓ ' + base) : base;
    }
  });

  const stGrupo = document.getElementById('mix-grupo-status');
  if (stGrupo) {
    if (_ui.tipoReceita === 'servico') {
      if (_ui.servico) {
        stGrupo.innerHTML = `<span style="color:#0F172A;font-weight:700;">Filtrado: ${escapeHtml(_ui.servico)}</span>
          <button class="pmix-clear" data-clear-mix="servico" style="margin-left:6px;">limpar</button>`;
      } else {
        stGrupo.textContent = 'clique para filtrar';
      }
    } else if (_ui.grupo) {
      stGrupo.innerHTML = `<span style="color:#0F172A;font-weight:700;">Filtrado: ${escapeHtml(_ui.grupo)}</span>
        <button class="pmix-clear" data-clear-mix="grupo" style="margin-left:6px;">limpar</button>`;
    } else {
      stGrupo.textContent = 'clique para filtrar';
    }
  }

  const stFab = document.getElementById('mix-fabricante-status');
  if (stFab) {
    if (_ui.fabricante) {
      stFab.innerHTML = `<span style="color:#0F172A;font-weight:700;">Filtrado: ${escapeHtml(_ui.fabricante)}</span>
        <button class="pmix-clear" data-clear-mix="fabricante" style="margin-left:6px;">limpar</button>`;
    } else {
      stFab.textContent = 'clique para filtrar';
    }
  }

  container.querySelectorAll('[data-clear-mix]').forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      const campo = btn.dataset.clearMix;
      if (campo === 'grupo') {
        _ui.grupo = '';
        const sel = document.getElementById('prod-filtro-grupo');
        if (sel) sel.value = '';
      } else if (campo === 'fabricante') {
        _ui.fabricante = '';
        const sel = document.getElementById('prod-filtro-fabricante');
        if (sel) sel.value = '';
      } else if (campo === 'servico') {
        _ui.servico = '';
      }
      _ui.page = 1;
      renderTabela();
    };
  });
}

// ------------------------------------------------------------
// Eventos
// ------------------------------------------------------------
function bindEventos(container, dados, per) {
  document.getElementById('prod-btn-import').onclick = () => abrirModalImportacao331();

  document.getElementById('prod-periodo').onchange = e => {
    const val = e.target.value;
    if (val === 'custom') {
      if (!_ui.periodo.customIni || !_ui.periodo.customFim) {
        const hj = new Date();
        const iniSug = isoDate(new Date(hj.getFullYear(), hj.getMonth(), 1));
        const fimSug = isoDate(hj);
        _ui.periodo.customIni = iniSug;
        _ui.periodo.customFim = fimSug;
      }
      _ui.periodo.tipo = 'custom';
      _ui.page = 1;
      _ui.servico = '';
      renderProdutos();
      return;
    }
    const parts = val.split(':');
    const tipo = parts[0];
    const valor = parts.slice(1).join(':');
    _ui.periodo.tipo = tipo;
    _ui.periodo.valor = valor;
    _ui.page = 1;
    _ui.servico = '';
    renderProdutos();
  };

  const aplicarCustom = document.getElementById('prod-custom-aplicar');
  if (aplicarCustom) {
    aplicarCustom.onclick = () => {
      const ini = document.getElementById('prod-custom-ini').value;
      const fim = document.getElementById('prod-custom-fim').value;
      if (!ini || !fim) { toast('Preencha data inicial e final.'); return; }
      if (ini > fim) { toast('A data inicial deve ser anterior à final.'); return; }
      _ui.periodo.tipo = 'custom';
      _ui.periodo.customIni = ini;
      _ui.periodo.customFim = fim;
      _ui.page = 1;
      _ui.servico = '';
      renderProdutos();
    };
  }

  document.getElementById('prod-refresh').onclick = async () => {
    state._produtosCacheVendas = {};
    state._produtosCacheMeta = {};
    state._produtosCountAtivos = null;
    await renderProdutos();
    toast('🔄 Produtos atualizados.');
  };

  const buscaEl = document.getElementById('prod-busca');
  if (buscaEl) {
    buscaEl.oninput = () => {
      _ui.busca = buscaEl.value;
      _ui.page = 1;
      renderTabela();
    };
  }

  const selGrupo = document.getElementById('prod-filtro-grupo');
  if (selGrupo) {
    selGrupo.onchange = () => {
      _ui.grupo = selGrupo.value;
      _ui.page = 1;
      renderTabela();
    };
  }

  const selFab = document.getElementById('prod-filtro-fabricante');
  if (selFab) {
    selFab.onchange = () => {
      _ui.fabricante = selFab.value;
      _ui.page = 1;
      renderTabela();
    };
  }

  const limpar = document.getElementById('prod-limpar');
  if (limpar) {
    limpar.onclick = () => {
      _ui.busca = ''; _ui.grupo = ''; _ui.fabricante = ''; _ui.servico = ''; _ui.quick = 'todos'; _ui.page = 1;
      if (buscaEl) buscaEl.value = '';
      if (selGrupo) selGrupo.value = '';
      if (selFab) selFab.value = '';
      renderTabela();
    };
  }

  container.querySelectorAll('[data-kpi]').forEach(el => {
    el.onclick = () => {
      const k = el.dataset.kpi;
      if (k === 'top') {
        if (dados.kpis.topProduto) abrirProduto360(dados.kpis.topProduto, per);
        return;
      }
      _ui.quick = k === 'todos' ? 'todos' : k;
      _ui.page = 1;
      renderTabela();
      const card = document.getElementById('prod-ranking-card');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });

  if (container._produtosMixHandler) {
    container.removeEventListener('click', container._produtosMixHandler);
  }
  container._produtosMixHandler = (e) => {
    const bar = e.target.closest('[data-mix-campo]');
    if (!bar) return;
    const campo = bar.dataset.mixCampo;
    const valor = bar.dataset.mixValor;
    const selG = document.getElementById('prod-filtro-grupo');
    const selF = document.getElementById('prod-filtro-fabricante');

    if (campo === 'grupo') {
      _ui.grupo = (_ui.grupo === valor) ? '' : valor;
      if (selG) selG.value = _ui.grupo;
    } else if (campo === 'fabricante') {
      _ui.fabricante = (_ui.fabricante === valor) ? '' : valor;
      if (selF) selF.value = _ui.fabricante;
    } else if (campo === 'servico') {
      _ui.servico = (_ui.servico === valor) ? '' : valor;
    }
    _ui.page = 1;
    renderTabela();

    const card = document.getElementById('prod-ranking-card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    let ativoAgora = '';
    if (campo === 'grupo') ativoAgora = _ui.grupo;
    else if (campo === 'fabricante') ativoAgora = _ui.fabricante;
    else if (campo === 'servico') ativoAgora = _ui.servico;
    if (ativoAgora) toast(`✓ Filtrado por ${campo === 'grupo' ? 'Grupo' : (campo === 'fabricante' ? 'Fabricante' : 'Serviço')}: ${ativoAgora}`);
  };
  container.addEventListener('click', container._produtosMixHandler);

  container.querySelectorAll('[data-open-prod]').forEach(el => {
    el.onclick = () => {
      const cod = el.dataset.openProd;
      const prod = dados.ranking.find(p => p.codigo === cod);
      if (prod) abrirProduto360(prod, per);
    };
  });

  const tbody = document.getElementById('prod-tbody');
  if (tbody) {
    tbody.addEventListener('click', e => {
      const tr = e.target.closest('tr[data-codigo]');
      if (!tr) return;
      const prod = dados.ranking.find(p => p.codigo === tr.dataset.codigo);
      if (prod) abrirProduto360(prod, per);
    });
  }

  container.querySelectorAll('.prod-table th[data-sort]').forEach(th => {
    th.onclick = () => {
      const col = th.dataset.sort;
      if (_ui.sortCol === col) {
        _ui.sortDir = _ui.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        _ui.sortCol = col;
        _ui.sortDir = ['codigo', 'descricao', 'grupo', 'fabricante'].includes(col) ? 'asc' : 'desc';
      }
      _ui.page = 1;
      renderTabela();
    };
  });
}

// ------------------------------------------------------------
// Produto 360
// ------------------------------------------------------------
function clientesPorNormMap() {
  const map = {};
  (state.clientes || []).forEach(c => {
    if (c.nome) map[normalizarNomeCliente(c.nome)] = c;
  });
  return map;
}

async function abrirProduto360(produto, per) {
  garantirEstilosProdutos();

  let modal = document.getElementById('modal-produto-360');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-produto-360';
    modal.className = 'modal';
    modal.innerHTML = '<div class="modal-content p360-modal-content"></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target.id === 'modal-produto-360') modal.classList.remove('show'); });
  }
  const mc = modal.querySelector('.modal-content');
  mc.className = 'modal-content p360-modal-content';

  const tipoLabel = produto.tipoReceita === 'servico' ? 'Serviço'
    : produto.tipoReceita === 'pneu' ? 'Pneu'
    : produto.tipoReceita === 'peca' ? 'Peça' : '';

  mc.innerHTML = `
    <div class="p360-header">
      <div style="min-width:0; flex:1;">
        <h2 style="font-size:17px; margin:0; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(produto.descricao)}</h2>
        <p style="font-size:12px; margin:4px 0 0; color:#64748b; overflow:hidden; text-overflow:ellipsis;">
          Cód.: <strong>${escapeHtml(produto.codigo)}</strong>
          ${produto.codigoFabricante ? ` · Cód. Fab.: <strong>${escapeHtml(produto.codigoFabricante)}</strong>` : ''}
          · Grupo: ${escapeHtml(produto.grupo)}${tipoLabel ? ' · ' + tipoLabel : ''}${produto.tipoReceita === 'servico' ? '' : ' · Fabricante: ' + escapeHtml(produto.fabricante)}
        </p>
      </div>
      <button class="btn btn-sm" id="p360-fechar" style="flex-shrink:0;">Fechar</button>
    </div>
    <div class="p360-scroll" id="p360-scroll">
      <div id="p360-body"><div class="p360-vazio">Carregando dados…</div></div>
    </div>
  `;
  modal.classList.add('show');
  document.getElementById('p360-fechar').onclick = () => modal.classList.remove('show');

  try {
    const dados = await carregarDadosProduto360(produto, per);
    const body = document.getElementById('p360-body');
    if (!body) return;
    body.innerHTML = renderProduto360Body(dados, produto);
    bindProduto360Eventos(body, dados);
  } catch (err) {
    console.error('[Produto 360]', err);
    const body = document.getElementById('p360-body');
    if (body) body.innerHTML = `<div class="p360-vazio" style="color:#dc2626;">Erro ao carregar: ${escapeHtml(err.message || '')}</div>`;
  }
}

async function carregarDadosProduto360(produto, per) {
  const buckets = gerarBucketsEvolucao(per);
  const rangeIni = buckets[0].ini;
  const rangeFim = buckets[buckets.length - 1].fim;

  const rowsRaw = await fetchAllPaginado(() =>
    session.sb
      .from('vendas_itens_produto_cliente_mom')
      .select('periodo_ini, periodo_fim, cliente_norm, vendedor_id, filial_id, valor, qtd, tipo_receita')
      .eq('produto_codigo', produto.codigo)
      .gte('periodo_fim', rangeIni)
      .lte('periodo_ini', rangeFim)
      .order('periodo_fim', { ascending: true })
      .order('periodo_ini', { ascending: true })
      .order('cliente_norm', { ascending: true })
      .order('vendedor_id', { ascending: true })
      .order('filial_id', { ascending: true })
      .order('tipo_receita', { ascending: true })
  );

  const adminIds = ui.incluirAdministrativos
    ? new Set()
    : new Set((state.vendedores || []).filter(v => v.papel === 'administrativo').map(v => v.id));

  const rows = (rowsRaw || []).filter(v => {
    if (!filialNoEscopo(v.filial_id, ui.escopoAtual)) return false;
    if (ui.modoVendedor && v.vendedor_id !== ui.modoVendedor) return false;
    if (!ui.incluirAdministrativos && v.vendedor_id && adminIds.has(v.vendedor_id)) return false;
    if (produto.tipoReceita && v.tipo_receita && v.tipo_receita !== produto.tipoReceita) return false;
    return true;
  });

  const porBucketVal = {};
  const porBucketQtd = {};
  const porCliente = {};
  const compradoresSet = new Set();
  let totalPeriodo = 0, qtdPeriodo = 0;
  let totalAnterior = 0, qtdAnterior = 0;

  rows.forEach(v => {
    const pIni = v.periodo_ini;
    const pFim = v.periodo_fim || pIni;
    const val = Number(v.valor) || 0;
    const qtd = Number(v.qtd) || 0;

    const fAt = fatorNoIntervalo(pIni, pFim, per.ini, per.fim);
    if (fAt > 0) { totalPeriodo += val * fAt; qtdPeriodo += qtd * fAt; }
    const fAnt = fatorNoIntervalo(pIni, pFim, per.antIni, per.antFim);
    if (fAnt > 0) { totalAnterior += val * fAnt; qtdAnterior += qtd * fAnt; }

    const pFimDay = dayNum(pFim);
    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      if (pFimDay >= b._iniDay && pFimDay <= b._fimDay) {
        const f = fatorNoIntervalo(pIni, pFim, b.ini, b.fim);
        if (f > 0) {
          porBucketVal[i] = (porBucketVal[i] || 0) + val * f;
          porBucketQtd[i] = (porBucketQtd[i] || 0) + qtd * f;
        }
        break;
      }
    }

    const cli = v.cliente_norm || '';
    if (cli) {
      compradoresSet.add(cli);
      if (!porCliente[cli]) porCliente[cli] = { valor: 0, qtd: 0, ultima: null };
      const fFull = fatorNoIntervalo(pIni, pFim, rangeIni, rangeFim);
      porCliente[cli].valor += val * fFull;
      porCliente[cli].qtd += qtd * fFull;
      if (pFim && (!porCliente[cli].ultima || pFim > porCliente[cli].ultima)) {
        porCliente[cli].ultima = pFim;
      }
    }
  });

  const evolucao = buckets.map((b, i) => ({
    valor: porBucketVal[i] || 0,
    qtd: porBucketQtd[i] || 0,
    label: b.label,
    labelCurto: b.labelCurto,
  }));

  const cliMap = clientesPorNormMap();

  const topClientes = Object.entries(porCliente)
    .map(([norm, info]) => {
      const c = cliMap[norm];
      return {
        norm,
        nome: c ? c.nome : norm,
        codigo: c ? c.codigo : '',
        cidade: c ? c.cidade : '',
        clienteId: c ? c.id : null,
        telefone: c ? c.telefone : '',
        vendedor: c ? c.vendedor : '',
        uf: c ? (c.uf || 'PA') : 'PA',
        ...info
      };
    })
    .sort((a, b) => b.valor - a.valor);

  const hoje = isoDate(new Date());
  const pararam = topClientes.filter(c => {
    if (!c.ultima) return false;
    return diffDias(c.ultima, hoje) >= 60;
  });

  const ativosCarteira = (state.clientes || []).filter(c => {
    if (!filialNoEscopo(c.filialId, ui.escopoAtual)) return false;
    if (ui.modoVendedor && c.vendedor !== ui.modoVendedor) return false;
    if (!c.ultimaCompra) return false;
    return diffDias(c.ultimaCompra, hoje) < 90;
  });
  const candidatosCross = ativosCarteira
    .filter(c => !compradoresSet.has(normalizarNomeCliente(c.nome)))
    .sort((a, b) => (b.valorMedioMensal || 0) - (a.valorMedioMensal || 0))
    .slice(0, 25)
    .map(c => ({
      norm: normalizarNomeCliente(c.nome),
      nome: c.nome,
      codigo: c.codigo || '',
      cidade: c.cidade || '',
      clienteId: c.id,
      telefone: c.telefone || '',
      vendedor: c.vendedor || '',
      uf: c.uf || 'PA',
      valor: c.valorMedioMensal || 0,
      ultima: c.ultimaCompra
    }));

  return {
    evolucao,
    periodoTotais: {
      atual: totalPeriodo,
      atualQtd: qtdPeriodo,
      anterior: totalAnterior,
      anteriorQtd: qtdAnterior,
      variacaoPct: totalAnterior > 0 ? ((totalPeriodo - totalAnterior) / totalAnterior) * 100 : null,
    },
    topClientes: topClientes.slice(0, 15),
    pararam: pararam.slice(0, 15),
    crossSell: candidatosCross,
    totalCompradores: compradoresSet.size,
    periodo: per,
  };
}

function renderAcoesCliente(c) {
  const zap = c.telefone
    ? `<button class="p360-btn" data-act="zap" data-norm="${escapeHtml(c.norm)}" title="Abrir WhatsApp">💬</button>`
    : '';
  const ligar = `<button class="p360-btn" data-act="ligar" data-norm="${escapeHtml(c.norm)}" title="Registrar ligação">📞</button>`;
  const ficha = c.clienteId
    ? `<button class="p360-btn" data-act="cli360" data-id="${escapeHtml(c.clienteId)}" title="Abrir Cliente 360">👁️</button>`
    : '';
  return `<div class="p360-actions">${zap}${ligar}${ficha}</div>`;
}

function renderProduto360Body(d, produto) {
  const per = d.periodo;
  const pTot = d.periodoTotais;
  const antTitle = per.rotuloAnterior.charAt(0) + per.rotuloAnterior.slice(1).toLowerCase();

  const totalEvolVal = d.evolucao.reduce((s, x) => s + (x.valor || 0), 0);
  const totalEvolQtd = d.evolucao.reduce((s, x) => s + (x.qtd || 0), 0);

  const maxEvol = Math.max(...d.evolucao.map(x => x.valor), 1);
  const TRACK_H = 90;

  const evolTitulo = {
    mes: 'Evolução (últimos 6 meses)',
    semana: 'Evolução (últimas 8 semanas)',
    trimestre: 'Evolução (últimos 4 trimestres)',
    semestre: 'Evolução (últimos 4 semestres)',
  }[per.evolucaoTipo] || 'Evolução';

  const itemLabel = produto.tipoReceita === 'servico' ? 'Serviço' : 'produto';

  const evolHtml = `
    <div class="p360-evol-head">
      <span class="p360-evol-resumo">Total no período exibido: <strong>${fmtBRL(totalEvolVal)}</strong> · <strong>${fmtNum(totalEvolQtd, 0)} un.</strong></span>
    </div>
    <div class="p360-evol-bar">
      ${d.evolucao.map(x => {
        const barPx = x.valor > 0 ? Math.max(6, Math.round((x.valor / maxEvol) * (TRACK_H - 6))) : 2;
        const valTxt = x.valor >= 1000 ? (x.valor / 1000).toFixed(1).replace('.', ',') + 'k' : (x.valor > 0 ? x.valor.toFixed(0) : '0');
        const qtdTxt = x.qtd > 0 ? fmtNum(x.qtd, 0) + ' un.' : '0 un.';
        return `
          <div class="p360-evol-col" title="${escapeHtml(x.label)}: ${fmtBRL(x.valor)} · ${fmtNum(x.qtd, 0)} un.">
            <div class="p360-evol-val">${valTxt}</div>
            <div class="p360-evol-track">
              <div class="p360-evol-fill ${x.valor <= 0 ? 'zero' : ''}" style="height:${barPx}px;"></div>
            </div>
            <div class="p360-evol-lbl">${escapeHtml(x.labelCurto)}</div>
            <div class="p360-evol-qtd">${qtdTxt}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const renderLista = (itens, tipoVazio, fmtVal, corVal) => {
    if (!itens || itens.length === 0) return `<div class="p360-vazio">${tipoVazio}</div>`;
    return itens.map(c => `
      <div class="p360-item">
        <div class="info">
          <div class="nome" title="${escapeHtml(c.nome)}">${escapeHtml(c.nome)}</div>
          <div class="sub">${c.codigo ? '[' + escapeHtml(c.codigo) + '] ' : ''}${c.cidade ? escapeHtml(c.cidade) : ''}${c.ultima ? ' · últ. ' + escapeHtml(c.ultima) : ''}</div>
        </div>
        <div class="val" style="color:${corVal};">${fmtVal(c)}</div>
        ${renderAcoesCliente(c)}
      </div>
    `).join('');
  };

  return `
    <div class="p360-kpi-row">
      <div class="p360-kpi">
        <div class="lbl">Faturamento ${per.rotuloNoPeriodo}</div>
        <div class="vl">${fmtBRL(pTot.atual)}</div>
        <div class="sub">${fmtNum(pTot.atualQtd, 0)} un. vendidas</div>
      </div>
      <div class="p360-kpi">
        <div class="lbl">${antTitle}</div>
        <div class="vl">${fmtBRL(pTot.anterior)}</div>
      </div>
      <div class="p360-kpi">
        <div class="lbl">Variação</div>
        <div class="vl" style="color:${pTot.variacaoPct != null && pTot.variacaoPct < 0 ? 'var(--af-vermelho)' : 'var(--af-verde)'};">
          ${pTot.variacaoPct != null ? (pTot.variacaoPct >= 0 ? '▲ ' : '▼ ') + Math.abs(pTot.variacaoPct).toFixed(1) + '%' : '—'}
        </div>
      </div>
      <div class="p360-kpi">
        <div class="lbl">Clientes no histórico</div>
        <div class="vl">${d.totalCompradores}</div>
      </div>
    </div>

    <div class="p360-card" style="margin-bottom:16px;">
      <div class="p360-title">📈 ${evolTitulo}</div>
      ${evolHtml}
    </div>

    <div class="p360-grid">
      <div class="p360-card">
        <div class="p360-title">🏆 Top clientes do ${itemLabel}</div>
        ${renderLista(d.topClientes, 'Sem clientes no período.', c => fmtBRL(c.valor), '#0F172A')}
      </div>
      <div class="p360-card">
        <div class="p360-title" style="color:var(--af-vermelho);">🔻 Compravam e pararam (60+ dias)</div>
        ${renderLista(d.pararam, 'Nenhum cliente parou há 60+ dias.', c => fmtBRL(c.valor), 'var(--af-vermelho)')}
      </div>
    </div>

    <div class="p360-grid" style="margin-top:16px;">
      <div class="p360-card">
        <div class="p360-title" style="color:#16a34a;">🎯 Oportunidade de cross-sell</div>
        ${renderLista(d.crossSell, 'Nenhum cliente ativo sem esse item.', c => fmtBRL(c.valor) + '/mês', '#16a34a')}
      </div>
      <div class="p360-card">
        <div class="p360-title">💡 Como agir</div>
        <div style="font-size:12px; color:#475569; line-height:1.6;">
          <p style="margin:0 0 6px;">• <strong>Top clientes:</strong> ligue para repor antes de acabarem (compra recorrente).</p>
          <p style="margin:0 0 6px;">• <strong>Quem parou:</strong> use o Zap ou ligue para reativar a compra deste item.</p>
          <p style="margin:0 0 6px;">• <strong>Cross-sell:</strong> clientes ativos que compram da empresa, mas não este item — abordagem de oferta direcionada.</p>
        </div>
      </div>
    </div>
  `;
}

function bindProduto360Eventos(bodyEl, dados) {
  const todosClientes = [...dados.topClientes, ...dados.pararam, ...dados.crossSell];
  const clientePorNorm = {};
  todosClientes.forEach(c => { if (c.norm) clientePorNorm[c.norm] = c; });

  bodyEl.onclick = e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    e.stopPropagation();

    const act = btn.dataset.act;
    const norm = btn.dataset.norm;
    const id = btn.dataset.id;
    const modal360 = document.getElementById('modal-produto-360');

    if (act === 'cli360' && id) {
      if (modal360) modal360.classList.remove('show');
      if (window._abrirCliente360) window._abrirCliente360(id);
      return;
    }

    const c = clientePorNorm[norm];
    if (!c) return;

    if (act === 'zap') {
      if (!c.telefone) { toast('⚠ Cliente sem telefone cadastrado.'); return; }
      let nomeVend = '';
      if (session && session.vendedor && session.vendedor.nome) nomeVend = session.vendedor.nome;
      else if (state.vendedorLogado && state.vendedorLogado.nome) nomeVend = state.vendedorLogado.nome;
      else if (ui.modoVendedor) {
        const v = (state.vendedores || []).find(x => x.id === ui.modoVendedor);
        if (v) nomeVend = v.nome;
      } else if (c.vendedor) {
        const v = (state.vendedores || []).find(x => x.id === c.vendedor);
        if (v) nomeVend = v.nome;
      }
      if (window._abrirWhatsApp) window._abrirWhatsApp(c.telefone, c.nome, nomeVend);
      else if (abrirWhatsApp) abrirWhatsApp(c.telefone, c.nome, nomeVend);
      return;
    }

    if (act === 'ligar') {
      if (modal360) modal360.classList.remove('show');
      if (!window._abrirModalLigacao) { toast('Modal de ligação indisponível.'); return; }
      window._abrirModalLigacao(null, {
        empresa: c.nome,
        codigo: c.codigo || '',
        cidade: c.cidade || '',
        estado: c.uf || 'PA',
        vendedor: c.vendedor || ui.modoVendedor || '',
        telefone: c.telefone || ''
      });
    }
  };
}